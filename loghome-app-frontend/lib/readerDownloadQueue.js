import { liveQuery } from 'dexie';
import { offlineDB } from './db.js';
import { connection, isConnectivityError } from './connectivity.js';
import { downloadReaderChapter, getDownloadedArticleIds, getReaderNovel } from './offlineReader.js';

const LEASE_MS = 12000;
const RENEW_MS = 3000;
const RETRY_MS = 6000;
const jobs = offlineDB.readerDownloadJobs;

export function queueReaderDownloads(novelId, articleIds) {
	const id = Number(novelId);
	const chapters = [...new Set(articleIds.map(Number))].filter(chapterId => Number.isSafeInteger(chapterId) && chapterId > 0);
	if (!Number.isSafeInteger(id) || id <= 0 || !chapters.length) return Promise.resolve(false);
	return offlineDB.transaction('rw', jobs, offlineDB.downloads, async () => {
		const previous = await jobs.get(id);
		if (previous?.state === 'pending') return false;
		const downloaded = new Set(await getDownloadedArticleIds(id));
		const remaining = chapters.filter(chapterId => !downloaded.has(chapterId));
		if (!remaining.length) return false;
		await jobs.put({
			novel_id: id, state: 'pending', remaining, total: remaining.length, completed: 0, failed: 0
		});
		return true;
	});
}

export function cancelReaderDownloads(novelId) {
	return offlineDB.transaction('rw', jobs, async () => {
		const job = await jobs.get(Number(novelId));
		if (job?.state === 'pending') await jobs.update(job.novel_id, { state: 'cancelled', lease: null });
	});
}

export function watchReaderDownloads(novelId, listener) {
	const subscription = liveQuery(async () => {
		const [job, downloaded] = await Promise.all([jobs.get(novelId), getDownloadedArticleIds(novelId)]);
		return { job, downloaded };
	}).subscribe({ next: listener, error: () => {} });
	return () => subscription.unsubscribe();
}

function claimNextJob() {
	return offlineDB.transaction('rw', jobs, async () => {
		const now = Date.now();
		const job = await jobs.where('state').equals('pending')
			.filter(item => !(item.lease?.expires > now) && !(item.retryAt > now)).first();
		if (!job) return null;
		const lease = { token: `${now}-${Math.random()}`, expires: now + LEASE_MS };
		await jobs.update(job.novel_id, { lease, retryAt: 0 });
		return { ...job, lease };
	});
}

async function ownedJob(claim) {
	const job = await jobs.get(claim.novel_id);
	return job?.state === 'pending' && job.lease?.token === claim.lease.token ? job : null;
}

function updateOwnedJob(claim, changes) {
	return offlineDB.transaction('rw', jobs, async () => {
		const job = await ownedJob(claim);
		if (!job) return false;
		await jobs.update(job.novel_id, changes);
		return true;
	});
}

// On success this runs in the same transaction as the chapter and its images.
async function checkpointChapter(claim, articleId, success) {
	const job = await ownedJob(claim);
	if (!job || job.remaining[0] !== articleId) throw new Error('Download ownership changed');
	const remaining = job.remaining.slice(1);
	const completed = job.completed + Number(success);
	const failed = job.failed + Number(!success);
	await jobs.update(job.novel_id, {
		remaining, completed, failed,
		...(remaining.length ? {} : { state: failed ? 'incomplete' : 'complete', lease: null })
	});
}

function pauseJob(job) {
	return updateOwnedJob(job, { lease: null, retryAt: Date.now() + RETRY_MS });
}

async function downloadJob(baseUrl, job, controller) {
	const { signal } = controller;
	const heartbeat = setInterval(() => {
		updateOwnedJob(job, { lease: { ...job.lease, expires: Date.now() + LEASE_MS } })
			.then(renewed => { if (!renewed) controller.abort(); })
			.catch(() => controller.abort());
	}, RENEW_MS);

	try {
		let novel;
		try {
			novel = await getReaderNovel(baseUrl, job.novel_id);
		} catch (_) {
			// Missing or inaccessible book metadata cannot be used for downloads.
		}
		if (signal.aborted) return;
		if (!novel) {
			if (connection.status !== 'online') await pauseJob(job);
			else await updateOwnedJob(job, { state: 'incomplete', lease: null });
			return;
		}
		for (const articleId of job.remaining) {
			if (signal.aborted) return;
			if (connection.status === 'offline') {
				await pauseJob(job);
				return;
			}
			try {
				await downloadReaderChapter(baseUrl, novel, articleId, signal,
					() => checkpointChapter(job, articleId, true));
			} catch (error) {
				if (signal.aborted || !await ownedJob(job)) return;
				if (connection.status === 'offline' || (error?.isAxiosError && isConnectivityError(error))) {
					await pauseJob(job);
					return;
				}
				await offlineDB.transaction('rw', jobs, () => checkpointChapter(job, articleId, false));
			}
		}
	} finally {
		clearInterval(heartbeat);
		await updateOwnedJob(job, { lease: null });
	}
}

export function startReaderDownloadWorker(baseUrl) {
	let stopped = false;
	let suspended = false;
	let running = false;
	let hasPending = false;
	let controller;

	async function wake() {
		if (running || stopped || suspended || connection.status === 'offline') return;
		running = true;
		try {
			while (!stopped && !suspended && connection.status !== 'offline') {
				const job = await claimNextJob();
				if (!job) {
					// A resumed Android WebView may have missed a change in another WebView.
					hasPending = Boolean(await jobs.where('state').equals('pending').first());
					return;
				}
				if (stopped || suspended) {
					await updateOwnedJob(job, { lease: null });
					return;
				}
				controller = new AbortController();
				await downloadJob(baseUrl, job, controller);
				controller = null;
			}
		} catch (_) {
			// An interrupted owner releases its lease or is replaced after it expires.
		} finally {
			running = false;
			controller = null;
		}
	}

	const subscription = liveQuery(() => jobs.where('state').equals('pending').count()).subscribe({
		next(count) {
			hasPending = count > 0;
			if (hasPending) wake();
		},
		error: () => {}
	});
	const timer = setInterval(() => { if (hasPending) wake(); }, 2000);
	const onPageHide = event => {
		if (!event.persisted) {
			stop();
			return;
		}
		suspended = true;
		controller?.abort();
	};
	const onPageShow = () => {
		suspended = false;
		wake();
	};
	const stop = () => {
		stopped = true;
		controller?.abort();
		subscription.unsubscribe();
		clearInterval(timer);
		window.removeEventListener('pagehide', onPageHide);
		window.removeEventListener('pageshow', onPageShow);
		window.removeEventListener('online', wake);
		window.removeEventListener('loghomeNetworkChange', wake);
		document.removeEventListener('visibilitychange', wake);
	};
	window.addEventListener('pagehide', onPageHide);
	window.addEventListener('pageshow', onPageShow);
	window.addEventListener('online', wake);
	window.addEventListener('loghomeNetworkChange', wake);
	document.addEventListener('visibilitychange', wake);
	return stop;
}
