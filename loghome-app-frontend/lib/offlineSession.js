const LAST_ACCOUNT_KEY = 'loghome_offline_account';
const ACCOUNT_SEEN_KEY = 'loghome_offline_account_seen';

export function readLocalJson(key, fallback = null) {
	try {
		return JSON.parse(localStorage.getItem(key)) ?? fallback;
	} catch (_) {
		return fallback;
	}
}

export function writeLocalJson(key, value) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch (_) {
		// Private browsing and a full storage quota may prevent snapshot caching.
	}
}

export function onlineSession() {
	const token = readLocalJson('token');
	return { userId: Number(token?.id) || 0, token: token?.tk || '' };
}

export function localAccountId() {
	const { userId } = onlineSession();
	if (userId) {
		if (readLocalJson(LAST_ACCOUNT_KEY) !== userId) writeLocalJson(LAST_ACCOUNT_KEY, userId);
		if (!readLocalJson(ACCOUNT_SEEN_KEY)) writeLocalJson(ACCOUNT_SEEN_KEY, true);
		return userId;
	}
	return Number(readLocalJson(LAST_ACCOUNT_KEY)) || 0;
}

export function mayUseLegacyGuestProgress() {
	return !readLocalJson(ACCOUNT_SEEN_KEY) && !readLocalJson('LogHomeUserInfo') && !onlineSession().token;
}

export function forgetLocalAccount() {
	localStorage.removeItem(LAST_ACCOUNT_KEY);
}

export function readAccountSnapshot(name, userId = localAccountId(), fallback = null) {
	return readLocalJson(`loghome_offline_${name}_${userId}`, fallback);
}

export function writeAccountSnapshot(name, value, userId = localAccountId()) {
	writeLocalJson(`loghome_offline_${name}_${userId}`, value);
}
