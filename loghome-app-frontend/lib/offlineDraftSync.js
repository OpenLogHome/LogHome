import axios from 'axios';
import { connection, isConnectivityError, supportsOfflineSync } from './connectivity.js';
import { offlineDB, writerArticleDB } from './db.js';
import { onlineSession } from './offlineSession.js';
import { acknowledgeOfflineDraft, acknowledgeOfflineWriterRevision, adoptCreatedOfflineDraft, beginOfflineDraftCreation, compareOfflineDraft, flagOfflineDraftConflict, getWriterSnapshot, notifyOfflineDraftsChanged, saveWriterSnapshot, withOfflineDraftSyncLock, writerBaseVersion } from './offlineWriter.js';
import { buildClientSyncTime, markWriterSyncSynced } from './writerSyncState.js';
import { getServerTime } from './utils.js';

let running;
let rejectedToken;

async function createCloudDraft(post, draft, canSync) {
	const payload = await beginOfflineDraftCreation(draft);
	if (!payload || !canSync()) return;
	const { data } = await post('add_article', {
		id: draft.novel_id, title: payload.title, content: payload.content,
		article_type: 'richtext', is_draft: 1, offline_create_key: draft.create_key,
		...(payload.volumeId ? { offline_volume_id: payload.volumeId } : {})
	});
	const remoteId = Number(data?.insertId);
	if (!(remoteId > 0)) return;
	if (draft.title !== payload.title || draft.content !== payload.content || !await acknowledgeOfflineDraft(draft)) {
		if (typeof adoptCreatedOfflineDraft === 'function') {
			await adoptCreatedOfflineDraft(draft, remoteId, payload);
		} else {
			await flagOfflineDraftConflict(draft);
		}
	}
	return true;
}

async function confirmSync(draft, article, base) {
	const createTime = article.create_time || buildClientSyncTime();
	await writerArticleDB.articles.add({
		user_id: draft.user_id, article_id: draft.article_id, title: article.title,
		content: article.content, create_time: createTime, is_slow_save: true
	});
	await saveWriterSnapshot(draft.user_id, article, base);
	if (await acknowledgeOfflineWriterRevision(draft, base)) {
		markWriterSyncSynced({
			userId: draft.user_id, articleId: draft.article_id, content: article.content,
			remoteCreateTime: createTime, remoteUpdatedAt: article.updated_at || ''
		});
	}
}

async function updateCloudDraft(get, post, draft, canSync) {
	const articleId = draft.article_id;
	const sessionId = `offline_${articleId}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
	const lock = { article_id: articleId, session_id: sessionId };
	try {
		await post('claim_article_edit_lock', { ...lock, if_available: true });
		if (!canSync()) return;
		const { data: remote } = await get('get_article_writer', articleId);
		const published = remote === 'no data' ? (await get('get_article', articleId)).data : null;
		const original = Array.isArray(published) ? published[0] : published;
		const current = remote === 'no data' ? original : remote;
		if (!current || current.current_access?.can_edit_draft !== true ||
			current.collaboration?.mode === 'realtime_crdt' || !canSync()) return;
		const version = writerBaseVersion(remote, original);
		const snapshot = await getWriterSnapshot(draft.user_id, articleId);
		const state = compareOfflineDraft(draft, remote, original, snapshot);
		if (!canSync()) return;
		if (state === 'synced') {
			await confirmSync(draft, current, version);
			return true;
		}
		if (state === 'conflict') {
			await flagOfflineDraftConflict(draft);
			return true;
		}
		const time = await getServerTime({ timeout: 4500 }) || buildClientSyncTime();
		if (!canSync()) return;
		const { data } = await post('upload_article_writer', {
			article_id: articleId, novel_id: draft.novel_id || current.novel_id,
			title: draft.title, content: draft.content, create_time: time, edit_session_id: sessionId,
			base_writer: { missing: remote === 'no data', content_hash: current.content_hash ?? null, title: current.title || '' }
		});
		const marker = data?.writer_snapshot;
		if (!marker?.content_hash) return;
		const article = {
			...current, article_id: articleId, title: draft.title, content: draft.content,
			create_time: marker.create_time || time, updated_at: marker.updated_at, content_hash: marker.content_hash
		};
		await confirmSync(draft, article, writerBaseVersion(article));
		return true;
	} catch (error) {
		if (error?.response?.data?.code === 'writer_revision_conflict') {
			await flagOfflineDraftConflict(draft);
			return true;
		}
		throw error;
	} finally {
		// Best-effort cleanup also covers a lost response to the lock request.
		await post('release_article_edit_lock', lock).catch(() => {});
	}
}

async function sendDrafts(baseUrl, mayRun) {
	const { userId, token } = onlineSession();
	const canSync = () => connection.status !== 'offline' && onlineSession().userId === userId &&
		Boolean(onlineSession().token) && mayRun();
	if (!userId || !token || token === rejectedToken || !canSync()) return;
	const drafts = await offlineDB.writerDrafts.where('user_id').equals(userId)
		.filter(draft => draft.pending && !draft.conflict).toArray();
	if (!drafts.length || !canSync() || !await supportsOfflineSync(baseUrl)) return;
	const auth = { timeout: 10000, headers: { Authorization: 'Bearer ' + token } };
	const post = (endpoint, body) => axios.post(`${baseUrl}/essays/${endpoint}`, body, auth);
	const get = (endpoint, id) => axios.get(`${baseUrl}/essays/${endpoint}?id=${id}`, auth);
	const changedNovels = new Set();
	for (const { article_id, novel_id } of drafts) {
		if (!canSync()) break;
		try {
			const changed = await withOfflineDraftSyncLock(userId, article_id, draft => {
				if (!canSync()) return;
				return article_id > 0 ? updateCloudDraft(get, post, draft, canSync) : createCloudDraft(post, draft, canSync);
			});
			if (changed) changedNovels.add(novel_id);
		} catch (error) {
			if (error?.response?.status === 401) {
				rejectedToken = token;
				break;
			}
			if (isConnectivityError(error)) break;
			// A locked chapter or revoked permission must not block other drafts.
		}
	}
	if (changedNovels.size && onlineSession().userId === userId) {
		notifyOfflineDraftsChanged(userId, [...changedNovels]);
	}
}

export function flushOfflineDrafts(baseUrl, mayRun = () => true) {
	if (!running) {
		running = sendDrafts(baseUrl, mayRun).catch(() => {}).finally(() => { running = null; });
	}
	return running;
}
