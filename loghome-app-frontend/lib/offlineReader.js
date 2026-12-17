import axios from 'axios';
import { articleDB, imgDB, offlineDB } from './db.js';
import { connection, isOffline, isConnectivityError, supportsOfflineSync } from './connectivity.js';
import { localAccountId, onlineSession, mayUseLegacyGuestProgress } from './offlineSession.js';
import { buildReaderUrl, getReaderMode } from '../common/reader-mode.js';

const READ_TIMEOUT = 6500;
const NON_NOVEL_TYPES = new Set(['spliter', 'mangaStrip', 'mangaPage', 'worldVocabulary']);

export function isReaderDownloadable(article) {
	return !NON_NOVEL_TYPES.has(article.article_type);
}

export function mergeReaderCatalog(catalog, local) {
	const byId = new Map(local.map(article => [article.article_id, article]));
	for (const article of catalog) byId.set(article.article_id, article);
	return [...byId.values()].sort((a, b) => a.article_chapter - b.article_chapter || a.article_id - b.article_id);
}

export function getDownloadedArticleIds(novelId) {
	return offlineDB.downloads.where('novel_id').equals(Number(novelId)).primaryKeys();
}

function normalizedArticle(article) {
	return {
		...article,
		article_id: Number(article.article_id),
		novel_id: Number(article.novel_id),
		article_chapter: Number(article.article_chapter)
	};
}

async function remoteOrLocal({ read, fetch, persist, localOnly }) {
	if (localOnly || isOffline()) {
		const cached = await read().catch(() => null);
		if (cached != null || localOnly || connection.status === 'offline') return cached;
	}
	try {
		const value = await fetch();
		if (value != null) await persist(value).catch(() => {});
		return value;
	} catch (error) {
		if (!isConnectivityError(error)) throw error;
		return read();
	}
}

export function getReaderNovel(baseUrl, novelId, localOnly = false) {
	const id = Number(novelId);
	if (!id) return Promise.resolve(null);
	return remoteOrLocal({
		localOnly,
		read: async () => (await articleDB.novels.get(id)) ||
			(await offlineDB.downloads.where('novel_id').equals(id).first())?.novel,
		fetch: async () => {
			const response = await axios.get(baseUrl + '/library/get_novel_by_id', { params: { id }, timeout: READ_TIMEOUT });
			return response.data?.[0] ? { ...response.data[0], novel_id: id } : null;
		},
		persist: novel => articleDB.novels.put(novel)
	});
}

export async function getLocalReaderArticles(novelId) {
	const id = Number(novelId);
	if (!id) return [];
	const [cached, downloaded] = await Promise.all([
		articleDB.articles.where('novel_id').anyOf(id, String(id)).toArray(),
		offlineDB.downloads.where('novel_id').equals(id).toArray()
	]);
	const articles = new Map(downloaded.map(item => [item.article_id, normalizedArticle(item.article)]));
	for (const item of cached) articles.set(Number(item.article_id), normalizedArticle(item));
	return [...articles.values()].filter(isReaderDownloadable)
		.sort((a, b) => a.article_chapter - b.article_chapter || a.article_id - b.article_id);
}

export async function getReaderCatalog(baseUrl, novelId, localOnly = false) {
	const id = Number(novelId);
	if (!id) return [];
	if (localOnly) return getLocalReaderArticles(id);
	const catalog = await remoteOrLocal({
		read: () => offlineDB.readerCatalogs.get(id).then(record => record?.articles),
		fetch: async () => {
			const response = await axios.get(baseUrl + '/library/get_articles', { params: { id }, timeout: READ_TIMEOUT });
			return Array.isArray(response.data) ? response.data.map(normalizedArticle) : null;
		},
		persist: articles => offlineDB.readerCatalogs.put({ novel_id: id, articles })
	});
	return catalog || getLocalReaderArticles(id);
}

export function getReaderArticle(baseUrl, articleId, { localOnly = false, countOnServer = false } = {}) {
	const id = Number(articleId);
	if (!id) return Promise.resolve(null);
	return remoteOrLocal({
		localOnly,
		read: async () => (await articleDB.articles.get(id)) || (await articleDB.articles.get(String(id))) ||
			(await offlineDB.downloads.get(id))?.article,
		fetch: async () => {
			const response = await axios.get(baseUrl + '/articles/get_article', {
				params: { id, isCaching: !countOnServer }, timeout: READ_TIMEOUT
			});
			return response.data?.[0] ? normalizedArticle(response.data[0]) : null;
		},
		persist: article => articleDB.articles.put(article)
	});
}

export async function getLocalReadingProgress(novelId, userId = localAccountId()) {
	const id = Number(novelId);
	if (!id) return null;
	const progress = await offlineDB.readingProgress.get([userId, id]).catch(() => null);
	if (progress) return progress;
	const [chapter, page] = userId === 0 && mayUseLegacyGuestProgress()
		? [Number(localStorage.getItem('ReaderHistory_' + id)), Number(localStorage.getItem('ReaderHistoryPage_' + id))]
		: [0, 0];
	return chapter ? { article_chapter: chapter, page_idx: page } : null;
}

export async function getOfflineReaderUrl(novelId, articleId) {
	const [articles, progress] = await Promise.all([
		getLocalReaderArticles(novelId), getLocalReadingProgress(novelId)
	]);
	const requestedId = Number(articleId || progress?.article_id);
	const savedChapter = Number(progress?.article_chapter);
	const match = articles.find(item => item.article_id === requestedId) ||
		(!articleId && articles.find(item => item.article_chapter === savedChapter)) ||
		(!articleId && (articles.find(item => item.article_chapter >= savedChapter) || articles[0]));
	if (!match) return '';
	return buildReaderUrl(getReaderMode(), {
		articleId: match.article_id, novelId, local: true
	});
}

export function recordReadingProgress(payload, userId = localAccountId()) {
	const novelId = Number(payload.novel_id);
	const articleId = Number(payload.article_id);
	if (!novelId || !articleId) return Promise.resolve();
	const page = payload.page_idx == null ? null : Number(payload.page_idx);
	return offlineDB.transaction('rw', offlineDB.readingProgress, async () => {
		const previous = await offlineDB.readingProgress.get([userId, novelId]);
		if (previous?.article_id === articleId && previous.page_idx === page && previous.offset === payload.offset) return;
		await offlineDB.readingProgress.put({
			user_id: userId, novel_id: novelId, article_id: articleId,
			article_chapter: Number(payload.article_chapter) || 0, page_idx: page,
			offset: payload.offset, pending: userId > 0, read_at: Math.max(Date.now(), (previous?.read_at || 0) + 1)
		});
	});
}

let progressSync;
let progressSyncRequested = false;
let rejectedProgressToken;
async function sendProgress(baseUrl) {
	const identity = onlineSession();
	if (!identity.userId || !identity.token || identity.token === rejectedProgressToken || isOffline()) return;
	const records = await offlineDB.readingProgress.where('user_id').equals(identity.userId).and(record => record.pending).toArray();
	if (!records.length || !await supportsOfflineSync(baseUrl)) return;
	for (const record of records) {
		const current = onlineSession();
		if (current.userId !== identity.userId || !current.token || isOffline()) break;
		try {
			const { offset, pending, read_at, user_id, ...progress } = record;
			const result = await axios.post(baseUrl + '/library/update_reading_progress', {
				...progress, client_read_at: new Date(read_at).toISOString()
			}, { timeout: READ_TIMEOUT, headers: { Authorization: 'Bearer ' + current.token } });
			if (result.data?.ignored) await rememberCloudReadingProgress(user_id, record.novel_id, result.data.progress);
			await offlineDB.readingProgress.where('[user_id+novel_id]').equals([user_id, record.novel_id])
				.filter(item => item.read_at === read_at).modify({ pending: false });
		} catch (error) {
			const status = error?.response?.status;
			if (status === 401) rejectedProgressToken = current.token;
			if (status === 401 || isConnectivityError(error)) break;
			if (status === 400 || status === 403 || status === 404) {
				await offlineDB.readingProgress.where('[user_id+novel_id]').equals([identity.userId, record.novel_id])
					.filter(item => item.read_at === record.read_at).modify({ pending: false });
			}
		}
	}
}

export function flushReadingProgress(baseUrl) {
	if (!progressSync) {
		progressSync = sendProgress(baseUrl).catch(() => {}).finally(() => {
			progressSync = null;
			if (progressSyncRequested) {
				progressSyncRequested = false;
				flushReadingProgress(baseUrl);
			}
		});
	} else {
		progressSyncRequested = true;
	}
	return progressSync;
}

export function normalizeReaderImageUrl(url) {
	return String(url || '').replace(/^http:/, 'https:');
}

function chapterImages(article) {
	let blocks;
	try {
		blocks = typeof article.content === 'string' ? JSON.parse(article.content) : article.content;
	} catch (_) {
		return [];
	}
	if (!Array.isArray(blocks)) return [];
	return [...new Set(blocks.filter(block => block?.type === 'image' && block.img)
		.map(block => normalizeReaderImageUrl(block.img)))];
}

export async function downloadReaderChapter(baseUrl, novel, articleId, signal, checkpoint) {
	const id = Number(articleId);
	const { data } = await axios.get(baseUrl + '/articles/get_article', {
		params: { id, isCaching: true }, timeout: READ_TIMEOUT, signal
	});
	const article = data?.[0] && normalizedArticle(data[0]);
	if (!article || article.novel_id !== Number(novel.novel_id) || !isReaderDownloadable(article)) {
		throw new Error('Chapter is unavailable');
	}
	const urls = chapterImages(article);
	const images = [];
	for (const url of urls) {
		if (signal?.aborted) throw new Error('Download cancelled');
		const cached = await offlineDB.downloadImages.get(url) || await imgDB.imgs.get(url);
		if (cached?.img_blob) {
			images.push({ img_url: url, img_blob: cached.img_blob });
			continue;
		}
		const response = await axios.get(url, { responseType: 'blob', timeout: 12000, signal });
		const type = response.data?.type || '';
		if (!response.data?.size || (type && type !== 'application/octet-stream' && !type.startsWith('image/'))) {
			throw new Error('Invalid chapter image');
		}
		images.push({ img_url: url, img_blob: response.data });
	}
	if (signal?.aborted) throw new Error('Download cancelled');
	const stores = [offlineDB.downloads, offlineDB.downloadImages];
	if (checkpoint) stores.push(offlineDB.readerDownloadJobs);
	await offlineDB.transaction('rw', stores, async () => {
		if (signal?.aborted) throw new Error('Download cancelled');
		if (checkpoint) await checkpoint();
		await offlineDB.downloadImages.bulkPut(images);
		await offlineDB.downloads.put({
			article_id: id, novel_id: article.novel_id, article, novel, urls,
			size: new Blob([JSON.stringify(article)]).size, downloaded_at: Date.now()
		});
	});
	return article;
}

export async function removeReaderDownload(articleId) {
	await offlineDB.transaction('rw', offlineDB.downloads, offlineDB.downloadImages, async () => {
		const record = await offlineDB.downloads.get(Number(articleId));
		if (!record) return;
		await offlineDB.downloads.delete(record.article_id);
		const remaining = await offlineDB.downloads.toArray();
		const referenced = new Set(remaining.flatMap(item => item.urls));
		await offlineDB.downloadImages.bulkDelete(record.urls.filter(url => !referenced.has(url)));
	});
}

export async function getReaderDownloadSize() {
	const [downloads, images] = await Promise.all([offlineDB.downloads.toArray(), offlineDB.downloadImages.toArray()]);
	return downloads.reduce((sum, item) => sum + item.size, 0) +
		images.reduce((sum, item) => sum + item.img_blob.size, 0);
}

export async function getLocalShelfBooks(userId = localAccountId()) {
	const [downloadIds, progress, legacyIds] = await Promise.all([
		offlineDB.downloads.orderBy('novel_id').uniqueKeys(),
		offlineDB.readingProgress.where('user_id').equals(userId).toArray(),
		userId === 0 && mayUseLegacyGuestProgress() ? articleDB.articles.orderBy('novel_id').uniqueKeys() : []
	]);
	const downloadSet = new Set(downloadIds);
	const ids = new Set([...progress.sort((a, b) => b.read_at - a.read_at).map(item => item.novel_id), ...downloadIds, ...legacyIds.map(Number)]);
	const books = await Promise.all([...ids].map(async id => {
		if (downloadSet.has(id)) {
			const entry = await offlineDB.downloads.where('novel_id').equals(id).first();
			if (entry?.novel) return entry.novel;
		}
		const [novel, count] = await Promise.all([
			articleDB.novels.get(id),
			articleDB.articles.where('novel_id').anyOf(id, String(id)).and(isReaderDownloadable).count()
		]);
		return count ? novel : null;
	}));
	return books.filter(Boolean);
}

export function mergeShelfHistory(history, localBooks) {
	const known = new Set(history.map(book => Number(book.novel_id)));
	return [...history, ...localBooks.filter(book => !known.has(Number(book.novel_id)))];
}

export function rememberCloudReadingProgress(userId, novelId, progress) {
	const readAt = new Date(progress?.last_read_time).getTime();
	if (!userId || !progress?.last_article_id || !Number.isFinite(readAt)) return Promise.resolve();
	const id = Number(novelId);
	return offlineDB.transaction('rw', offlineDB.readingProgress, async () => {
		const previous = await offlineDB.readingProgress.get([userId, id]);
		if (previous?.read_at >= readAt) return;
		await offlineDB.readingProgress.put({
			user_id: userId, novel_id: id, article_id: Number(progress.last_article_id),
			article_chapter: Number(progress.last_article_chapter), page_idx: progress.last_page_idx,
			read_at: readAt, pending: false
		});
	});
}
