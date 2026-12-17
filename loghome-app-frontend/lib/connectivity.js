import Vue from 'vue';
import axios from 'axios';

const browserOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

export const connection = Vue.observable({ status: browserOnline() ? 'online' : 'offline' });

export const UNREACHABLE_FAILURE_THRESHOLD = 2;

let nativeOnline;
let lastApiResult = 0;
let requestSequence = 0;
let consecutiveFailures = 0;
let apiAvailable = true;
let installed = false;

function updateStatus() {
	connection.status = !(nativeOnline ?? browserOnline()) ? 'offline' : apiAvailable ? 'online' : 'unreachable';
}

export function isOffline() {
	return connection.status !== 'online';
}

export function isConnectivityError(error) {
	const status = error?.response?.status;
	return !axios.isCancel(error) && (!status || status === 408 || status >= 500);
}

export function installConnectivity(baseUrl) {
	if (installed) return;
	installed = true;
	const apiBase = baseUrl.replace(/\/$/, '') + '/';
	const resetTransport = () => {
		lastApiResult = ++requestSequence;
		consecutiveFailures = 0;
		apiAvailable = true;
		updateStatus();
	};
	const onNativeNetwork = event => {
		if (typeof event.detail?.online !== 'boolean') return;
		if (nativeOnline === event.detail.online) return;
		nativeOnline = event.detail.online;
		resetTransport();
	};
	window.addEventListener('online', resetTransport);
	window.addEventListener('offline', resetTransport);
	window.addEventListener('loghomeNetworkChange', onNativeNetwork);
	window.jsBridge?.ready?.(() => {
		const bridge = window.jsBridge;
		if (bridge.getNetworkState) {
			bridge.getNetworkState().then(detail => {
				if (nativeOnline === undefined) onNativeNetwork({ detail });
			}).catch(() => {});
		}
	});
	axios.interceptors.request.use(config => {
		if (typeof config.url === 'string' && config.url.startsWith(apiBase)) {
			config.loghomeApiSequence = ++requestSequence;
		}
		return config;
	});
	const observe = (config, available) => {
		if (!config?.loghomeApiSequence) return;
		if (available) {
			if (config.loghomeApiSequence > lastApiResult || !apiAvailable) {
				lastApiResult = Math.max(lastApiResult, config.loghomeApiSequence);
				consecutiveFailures = 0;
				apiAvailable = true;
				updateStatus();
			}
			return;
		}
		if (config.loghomeIgnoreConnectivity) return;
		if (!(config.loghomeApiSequence > lastApiResult)) return;
		lastApiResult = config.loghomeApiSequence;
		consecutiveFailures += 1;
		if (consecutiveFailures >= UNREACHABLE_FAILURE_THRESHOLD) {
			apiAvailable = false;
			updateStatus();
		}
	};
	axios.interceptors.response.use(response => {
		observe(response.config, true);
		return response;
	}, error => {
		if (!axios.isCancel(error)) observe(error.config, !isConnectivityError(error));
		return Promise.reject(error);
	});
}

const syncSupportCache = new Map();

export function supportsOfflineSync(baseUrl) {
	if (connection.status === 'offline') return Promise.resolve(false);
	const cached = syncSupportCache.get(baseUrl);
	if (cached && cached.expiresAt > Date.now()) return cached.request;
	const entry = { expiresAt: Date.now() + 60000 };
	entry.request = axios.get(baseUrl + '/library/offline_sync_capabilities', { timeout: 5000 })
		.then(({ data }) => data?.version === 1)
		.catch(error => {
			if (isConnectivityError(error)) syncSupportCache.delete(baseUrl);
			return false;
		});
	syncSupportCache.set(baseUrl, entry);
	return entry.request;
}
