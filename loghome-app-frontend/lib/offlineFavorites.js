import axios from 'axios';
import { connection } from './connectivity.js';
import { localAccountId, onlineSession, readAccountSnapshot, writeAccountSnapshot } from './offlineSession.js';

const pending = new Map();

export function getCachedFavorites(userId = localAccountId()) {
	if (!userId) return null;
	const books = readAccountSnapshot('favorites', userId);
	return Array.isArray(books) ? books : null;
}

export function refreshFavorites(baseUrl) {
	const { userId, token } = onlineSession();
	if (!userId || !token || connection.status === 'offline') return Promise.resolve(null);
	const key = `${baseUrl}:${userId}`;
	if (pending.has(key)) return pending.get(key);

	const request = axios.get(baseUrl + '/bookcase/get_likes_of', {
		headers: { Authorization: 'Bearer ' + token },
		timeout: 6500,
		responseType: 'json'
	}).then(({ data: books }) => {
		if (onlineSession().userId !== userId || !Array.isArray(books) ||
			!books.every(book => Number(book?.novel_id) > 0 && typeof book.name === 'string')) return null;
		// Store only the data used to render and order the offline shelf.
		writeAccountSnapshot('favorites', books.map(({ novel_id, name, picUrl, novel_type, is_haycraft, update_time }) => ({
			novel_id, name, picUrl, novel_type, is_haycraft, update_time
		})), userId);
		return books;
	}).finally(() => pending.delete(key));
	pending.set(key, request);
	return request;
}
