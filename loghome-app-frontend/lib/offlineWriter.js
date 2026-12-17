import { offlineDB, writerArticleDB } from './db.js';
import { onlineSession } from './offlineSession.js';
import { areLegacyContentsEquivalent } from './writerEditorLegacyAdapter.js';

export function writerBaseVersion(writer, published) {
	const article = writer && writer !== 'no data' ? writer : published;
	if (!article) return '';
	return JSON.stringify([
		writer && writer !== 'no data' ? 'writer' : 'article',
		String(article.updated_at || article.update_time || ''),
		String(article.create_time || ''),
		String(article.content_hash || article.content || ''),
		String(article.title || '')
	]);
}

export function sameWriterContent(left, right) {
	if (left?.title !== right?.title || typeof left?.content !== 'string' ||
		typeof right?.content !== 'string') return false;
	if (left.content === right.content) return true;
	try {
		return Array.isArray(JSON.parse(left.content)) && Array.isArray(JSON.parse(right.content)) &&
			areLegacyContentsEquivalent(left.content, right.content);
	} catch (_) {
		return false;
	}
}

export function compareOfflineDraft(draft, writer, published, snapshot) {
	const current = writer === 'no data' ? published : writer;
	if (sameWriterContent(draft, current)) return 'synced';
	if (!draft.baseVersion || !current) return 'conflict';
	if (draft.baseVersion === writerBaseVersion(writer, published)) return 'upload';

	// Old drafts recorded timestamps as well as content. An equivalent cloud
	// revision can be saved again (or created from the published copy) meanwhile.
	let base;
	try {
		base = JSON.parse(draft.baseVersion);
	} catch (_) {
		return 'conflict';
	}
	if (Array.isArray(base) && base.length === 5 && (base[0] === 'writer' || base[0] === 'article') &&
		base[4] === String(current.title || '') && base[3] &&
		base[3] === String(current.content_hash || current.content || '')) return 'upload';
	if (snapshot?.baseVersion === draft.baseVersion && sameWriterContent(snapshot.article, current)) return 'upload';
	return 'conflict';
}

export function offlineDraftChoiceMatches(choice, draft, remoteVersion) {
	return Boolean(choice && remoteVersion && choice.localRevision === draft.updated_at &&
		choice.remoteVersion === remoteVersion);
}

export const OFFLINE_DRAFT_CHANGE_EVENT = 'loghomeOfflineDraftsChanged';

export function notifyOfflineDraftsChanged(userId, novelIds) {
	const detail = { userId, novelIds };
	window.dispatchEvent(new CustomEvent(OFFLINE_DRAFT_CHANGE_EVENT, { detail }));
	// Android opens the catalog and editor in separate WebViews.
	try {
		localStorage.setItem(OFFLINE_DRAFT_CHANGE_EVENT, JSON.stringify({ ...detail, changedAt: Date.now() }));
	} catch (_) {
		// The catalog also reloads the draft state on resume.
	}
}

export async function getOfflineDrafts(userId, novelId, articles = []) {
	if (!userId || !Number(novelId)) return [];
	const scoped = await offlineDB.writerDrafts.where('[user_id+novel_id]').equals([userId, Number(novelId)]).toArray();
	if (!articles.length) return scoped;
	const knownIds = new Set(articles.map(article => Number(article.article_id)));
	const older = await offlineDB.writerDrafts.where('[user_id+novel_id]').equals([userId, 0]).toArray();
	return [...scoped, ...older.filter(draft => knownIds.has(draft.article_id))];
}

export function countOfflineDraftText(content) {
	if (!content) return 0;
	if (typeof content === 'string') {
		try {
			const parsed = JSON.parse(content);
			if (Array.isArray(parsed)) {
				return parsed.reduce((sum, block) => {
					if (block && block.type !== 'image' && typeof block.value === 'string') {
						return sum + block.value.length;
					}
					return sum;
				}, 0);
			}
			if (parsed && typeof parsed.desc === 'string') {
				return parsed.desc.length;
			}
		} catch (_) {
			return content.length;
		}
		return 0;
	}
	return 0;
}

export function mergeWriterCatalog(articles, drafts) {
	const byChapter = new Map(drafts.map(draft => [draft.article_id, draft]));
	const catalog = articles.map(article => {
		const draft = byChapter.get(Number(article.article_id));
		byChapter.delete(Number(article.article_id));
		return draft
			? {
				...article,
				title: draft.title,
				localDraft: draft,
				localTextCount: countOfflineDraftText(draft.content),
				localUpdatedAt: Number(draft.updated_at) || 0
			}
			: article;
	});
	const volumes = new Set(catalog.filter(article => article.article_type === 'spliter').map(article => Number(article.article_id)));
	const byVolume = new Map();
	const highest = catalog.reduce((max, article) => Math.max(max, Number(article.article_chapter) || 0), 0);
	const missing = [...byChapter.values()].sort((a, b) => b.article_id - a.article_id);
	missing.forEach((draft, index) => {
		const volume = Number(draft.volume_id) || 0;
		const key = volumes.has(volume) ? volume : 0;
		if (!byVolume.has(key)) byVolume.set(key, []);
		byVolume.get(key).push({
			...draft,
			localDraft: draft,
			offlineLocal: true,
			articleStatusChecked: true,
			localTextCount: countOfflineDraftText(draft.content),
			localUpdatedAt: Number(draft.updated_at) || 0,
			article_chapter: highest + index + 1
		});
	});

	const rows = [];
	let previousVolume = 0;
	for (const article of catalog) {
		if (article.article_type === 'spliter') {
			if (previousVolume) rows.push(...(byVolume.get(previousVolume) || []));
			previousVolume = Number(article.article_id);
		}
		rows.push(article);
	}
	if (previousVolume) rows.push(...(byVolume.get(previousVolume) || []));
	return [...rows, ...(byVolume.get(0) || [])];
}

export async function getOfflineWriterWorks(userId) {
	if (!userId) return [];
	const catalogs = await offlineDB.writerCatalogs.where('user_id').equals(userId).toArray();
	return catalogs.map(catalog => ({
		...catalog.novel, novel_id: catalog.novel_id, current_access: catalog.access,
		picUrl: catalog.novel?.picUrl || './static/icons/book-cover.svg'
	})).filter(novel => novel.name && !['world', 'manga'].includes(novel.novel_type));
}

export async function getLegacyWriterDraft(userId, articleId) {
	if (!userId || !articleId) return null;
	const rows = await writerArticleDB.articles.where('[user_id+article_id]')
		.equals([userId, Number(articleId)]).toArray();
	return rows.sort((a, b) => String(b.create_time).localeCompare(String(a.create_time)) || b.id - a.id)[0];
}

export function getWriterSnapshot(userId, articleId) {
	return offlineDB.writerSnapshots.get([userId, Number(articleId)]);
}

export function saveWriterSnapshot(userId, article, baseVersion) {
	if (!userId || !Number(article.article_id)) return Promise.resolve();
	const snapshot = {
		user_id: userId, article_id: Number(article.article_id),
		novel_id: Number(article.novel_id || article.novel_info?.novel_id) || 0,
		article, baseVersion
	};
	return offlineDB.writerSnapshots.put(snapshot);
}

export function getOfflineDraft(userId, articleId) {
	return offlineDB.writerDrafts.get([userId, Number(articleId)]);
}

export function generateOfflineCreateKey() {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function createOfflineDraft(userId, novelId, title, content = '[]', volumeId = 0) {
	if (!userId || !Number(novelId)) throw new Error('A local account and work are required');
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	const key = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
	const articleId = -Math.floor(Date.now() * 1024 + (((bytes[0] << 8) | bytes[1]) % 1024));
	const draft = {
		user_id: userId, article_id: articleId, novel_id: Number(novelId),
		create_key: key, title, content, volume_id: Number(volumeId) || 0, article_type: 'richtext', is_draft: 1,
		pending: true, updated_at: Date.now()
	};
	await offlineDB.writerDrafts.add(draft);
	return draft;
}

export async function removeOfflineDraft(userId, articleId, { novelId = 0, clearSnapshot = false, clearLegacy = false } = {}) {
	const uid = Number(userId);
	const aid = Number(articleId);
	if (!uid || !aid) return false;
	const existing = await Promise.resolve(offlineDB?.writerDrafts?.get?.([uid, aid])).catch(() => null);
	const targetNovelId = Number(novelId || existing?.novel_id) || 0;
	if (offlineDB?.writerDrafts?.delete) {
		await Promise.resolve(offlineDB.writerDrafts.delete([uid, aid])).catch(() => {});
	} else if (offlineDB?.writerDrafts?.where) {
		await Promise.resolve(
			offlineDB.writerDrafts.where('[user_id+article_id]').equals([uid, aid]).filter(() => true).delete()
		).catch(() => {});
	}
	if ((clearSnapshot || aid < 0) && offlineDB?.writerSnapshots?.delete) {
		await Promise.resolve(offlineDB.writerSnapshots.delete([uid, aid])).catch(() => {});
	}
	if ((clearLegacy || aid < 0) && writerArticleDB?.articles?.where) {
		await Promise.resolve(
			writerArticleDB.articles.where('[user_id+article_id]').equals([uid, aid]).delete()
		).catch(() => {});
	}
	if (typeof window !== 'undefined') {
		notifyOfflineDraftsChanged(uid, [targetNovelId]);
	}
	return Boolean(existing);
}

export function resetOfflineDraftCreation(userId, articleId) {
	const key = [Number(userId), Number(articleId)];
	return offlineDB.transaction('rw', offlineDB.writerDrafts, async () => {
		const current = await offlineDB.writerDrafts.get(key);
		if (!current) return null;
		const updated = {
			...current,
			create_key: generateOfflineCreateKey(),
			create_payload: null,
			conflict: false,
			pending: true,
			updated_at: Math.max(Date.now(), (current.updated_at || 0) + 1)
		};
		await offlineDB.writerDrafts.put(updated);
		return updated;
	});
}

export function adoptCreatedOfflineDraft(draft, remoteId, payload) {
	const uid = Number(draft?.user_id);
	const oldId = Number(draft?.article_id);
	const nextId = Number(remoteId);
	if (!uid || !(nextId > 0)) return Promise.resolve(false);
	return offlineDB.transaction('rw', offlineDB.writerDrafts, async () => {
		const current = await offlineDB.writerDrafts.get([uid, oldId]);
		if (!current) return true;
		const unchanged =
			current.updated_at === draft.updated_at &&
			current.title === payload.title &&
			current.content === payload.content;
		if (offlineDB.writerDrafts.delete) {
			await offlineDB.writerDrafts.delete([uid, oldId]);
		} else {
			await acknowledgeOfflineDraft(current);
		}
		if (unchanged) return true;
		const baseVersion = writerBaseVersion('no data', {
			article_id: nextId,
			title: payload.title,
			content: payload.content
		});
		const existingRemote = await offlineDB.writerDrafts.get([uid, nextId]);
		if (!existingRemote || (current.updated_at || 0) >= (existingRemote.updated_at || 0)) {
			await offlineDB.writerDrafts.put({
				user_id: uid,
				article_id: nextId,
				novel_id: Number(current.novel_id || draft.novel_id) || 0,
				article_type: current.article_type || 'richtext',
				is_draft: 1,
				title: current.title,
				content: current.content,
				baseVersion,
				conflict: false,
				pending: true,
				updated_at: Math.max(Date.now(), (current.updated_at || 0) + 1)
			});
		}
		return false;
	});
}

export function saveOfflineDraft(userId, article, { baseVersion, conflict = false } = {}) {
	const articleId = Number(article.article_id);
	if (!userId || !articleId) return Promise.reject(new Error('Local draft identity is missing'));
	return offlineDB.transaction('rw', offlineDB.writerDrafts, async () => {
		const previous = await getOfflineDraft(userId, articleId);
		const draft = {
			...previous, user_id: userId, article_id: articleId,
			novel_id: Number(article.novel_id || article.novel_info?.novel_id || previous?.novel_id) || 0,
			article_type: article.article_type || previous?.article_type || 'richtext',
			is_draft: article.is_draft ?? 1, title: article.title, content: article.content,
			baseVersion: previous?.baseVersion ?? baseVersion ?? '',
			conflict: conflict || previous?.conflict || false, pending: true,
			updated_at: Math.max(Date.now(), (previous?.updated_at || 0) + 1)
		};
		if (previous?.pending && previous.title === draft.title && previous.content === draft.content &&
			previous.conflict === draft.conflict && previous.novel_id === draft.novel_id &&
			previous.article_type === draft.article_type && previous.is_draft === draft.is_draft &&
			previous.baseVersion === draft.baseVersion) return previous;
		await offlineDB.writerDrafts.put(draft);
		return draft;
	});
}

export function acknowledgeOfflineDraft(draft) {
	return offlineDB.writerDrafts.where('[user_id+article_id]').equals([draft.user_id, draft.article_id])
		.filter(current => current.updated_at === draft.updated_at).delete();
}

export function acknowledgeOfflineWriterRevision(draft, baseVersion) {
	return offlineDB.transaction('rw', offlineDB.writerDrafts, async () => {
		if (await acknowledgeOfflineDraft(draft)) return true;
		await offlineDB.writerDrafts.where('[user_id+article_id]').equals([draft.user_id, draft.article_id])
			.filter(current => current.baseVersion === draft.baseVersion)
			.modify({ baseVersion, conflict: false });
		return false;
	});
}

export function flagOfflineDraftConflict(draft) {
	return offlineDB.writerDrafts.update([draft.user_id, draft.article_id], { conflict: true });
}

// Android can have several WebViews open on the same database.
export async function withOfflineDraftSyncLock(userId, articleId, sync, { allowConflict = false } = {}) {
	const key = [userId, Number(articleId)];
	const claim = { id: `${Date.now()}-${Math.random()}`, expires: Date.now() + 120000 };
	const draft = await offlineDB.transaction('rw', offlineDB.writerDrafts, async () => {
		const current = await offlineDB.writerDrafts.get(key);
		if (!current || (current.conflict && !allowConflict) || current.syncClaim?.expires > Date.now()) return null;
		await offlineDB.writerDrafts.update(key, { syncClaim: claim });
		return current;
	});
	if (!draft) return;
	try {
		return await sync(draft);
	} finally {
		await offlineDB.writerDrafts.where('[user_id+article_id]').equals(key)
			.filter(current => current.syncClaim?.id === claim.id).modify({ syncClaim: null });
	}
}

export function writerSessionMatches(userId) {
	const active = onlineSession();
	return Boolean(active.token && active.userId && active.userId === userId);
}

export function beginOfflineDraftCreation(draft) {
	return offlineDB.transaction('rw', offlineDB.writerDrafts, async () => {
		const current = await getOfflineDraft(draft.user_id, draft.article_id);
		if (!current) return null;
		if (current.create_payload) return current.create_payload;
		const payload = { title: current.title, content: current.content, volumeId: current.volume_id };
		await offlineDB.writerDrafts.update([draft.user_id, draft.article_id], { create_payload: payload });
		return payload;
	});
}
