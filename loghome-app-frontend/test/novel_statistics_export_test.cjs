const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../pages/writers/novel_statistics.vue');
const source = fs.readFileSync(file, 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]
	.replace(/^import .*$/gm, '').replace('export default', 'module.exports =');
const downloadPath = '/essays/download_export/' + 'a'.repeat(48);

function page({ bridge, get }) {
	const requests = [], toasts = [], clicks = [], revoked = [], timers = [];
	const module = { exports: {} };
	const anchor = { click() { clicks.push([this.href, this.download]); }, remove() {} };
	vm.runInNewContext(source, {
		module, URL, console: { error() {} },
		window: { jsBridge: bridge, URL: { createObjectURL: () => 'blob:csv', revokeObjectURL: url => revoked.push(url) } },
		document: { createElement: () => anchor, body: { appendChild() {} } },
		axios: { get(url, options) { requests.push([url, options]); return get(); } },
		uni: { showToast(options) { toasts.push(options.title); } },
		setTimeout(callback) { timers.push(callback); },
	}, { filename: file });
	const component = module.exports;
	const instance = Object.assign(component.data(), {
		novel_id: 11, $baseUrl: 'https://api.example.test', $t: key => key,
		authHeaders: () => ({ Authorization: 'Bearer private-token' }),
	});
	return { instance, run: component.methods.exportCsv.bind(instance), requests, toasts, clicks, revoked, timers };
}

test('Android gets a link via the authenticated API and opens it once without a blob or login token', async () => {
	const opened = [];
	const state = page({
		bridge: { inApp: true, openInBrowser: async url => { opened.push(url); return true; } },
		get: async () => ({ data: { download_url: downloadPath } }),
	});
	await Promise.all([state.run(90), state.run(30)]);
	assert.equal(state.requests.length, 1);
	const [[endpoint, options]] = state.requests;
	assert.equal(endpoint, 'https://api.example.test/articles/export_novel_statistics');
	assert.equal(options.headers.Authorization, 'Bearer private-token');
	assert.equal(options.responseType, 'json');
	assert.deepEqual({ ...options.params }, { novel_id: 11, days: 90, download_mode: 'url' });
	assert.deepEqual(opened, ['https://api.example.test' + downloadPath]);
	assert.deepEqual(state.clicks, []);
	assert.deepEqual(state.toasts, []);
	assert.equal(state.instance.exportingCsv, false);
});

test('Android rejects a foreign link and reports a browser launch failure', async () => {
	const opened = [];
	let url = 'https://untrusted.example' + downloadPath;
	const state = page({
		bridge: { inApp: true, openInBrowser: async link => { opened.push(link); return false; } },
		get: async () => ({ data: { download_url: url } }),
	});
	await state.run(30);
	assert.deepEqual(opened, []);
	url = downloadPath;
	await state.run(30);
	assert.deepEqual(opened, ['https://api.example.test' + downloadPath]);
	assert.equal(state.toasts.length, 2);
	assert.equal(state.instance.exportingCsv, false);
});

test('web browsers still download a CSV attachment before releasing the blob URL', async () => {
	const state = page({ get: async () => ({ data: new Blob(['csv']) }) });
	await state.run(30);
	const [[, options]] = state.requests;
	assert.equal(options.responseType, 'blob');
	assert.deepEqual({ ...options.params }, { novel_id: 11, days: 30 });
	assert.deepEqual(state.clicks, [['blob:csv', 'novel_11_stats_30d.csv']]);
	assert.deepEqual(state.revoked, []);
	state.timers[0]();
	assert.deepEqual(state.revoked, ['blob:csv']);
	assert.deepEqual(state.toasts, []);
});
