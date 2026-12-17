const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');
const { createDownloadStore } = require('../bin/novelExportDownloads');

function loadRouter(filename, query, downloads) {
	const module = { exports: {} };
	const auth = (req, res, next) => {
		const userId = { 'Bearer owner': 7, 'Bearer visitor': 8 }[req.headers.authorization];
		if (!userId) return res.sendStatus(401);
		req.user = [{ user_id: userId }];
		next();
	};
	vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../routes', filename), 'utf8'), {
		module, exports: module.exports, process: { env: {} }, Buffer,
		require(name) {
			if (name === 'express') return express;
			if (name === '../sql.js') return { query };
			if (name === '../bin/auth.js') return auth;
			if (name === '../bin/readerExcerpts.js') return { registerReaderExcerpts() {} };
			if (name === 'node-schedule') return { scheduleJob() {} };
			if (name === '../bin/novelExportDownloads') return { downloads };
			return {};
		},
	}, { filename });
	return module.exports;
}

test('the author can hand off the same CSV to a system browser using an expiring link', async t => {
	let now = 0;
	const downloads = createDownloadStore({ now: () => now });
	const query = async sql => {
		if (sql.includes('SELECT author_id, name FROM novels')) return [{ author_id: 7 }];
		if (sql.includes('FROM novel_statistics')) return [{ statistic_date: '2026-10-30', clicks: 12 }];
		if (sql.includes('SELECT n.clicks')) return [];
		throw new Error('Unexpected query');
	};
	const app = express();
	app.use('/articles', loadRouter('articles.js', query, downloads));
	app.use('/essays', loadRouter('essays.js', query, downloads));
	const server = app.listen(0, '127.0.0.1');
	await once(server, 'listening');
	t.after(() => new Promise(resolve => server.close(resolve)));
	const base = `http://127.0.0.1:${server.address().port}`;
	const exportEndpoint = `${base}/articles/export_novel_statistics?novel_id=11&days=90`;
	const linkEndpoint = `${exportEndpoint}&download_mode=url`;
	const owner = { headers: { Authorization: 'Bearer owner' } };
	assert.equal((await fetch(linkEndpoint)).status, 401);
	assert.equal((await fetch(linkEndpoint, { headers: { Authorization: 'Bearer visitor' } })).status, 403);
	assert.equal((await fetch(`${exportEndpoint}&download_mode=invalid`, owner)).status, 400);

	const linkResponse = await fetch(linkEndpoint, owner);
	assert.equal(linkResponse.status, 200);
	assert.equal(linkResponse.headers.get('cache-control'), 'private, no-store');
	const link = await linkResponse.json();
	assert.match(link.download_url, /^\/essays\/download_export\/[a-f0-9]{48}$/);
	assert.equal(link.filename, 'novel_11_stats_90d.csv');

	const direct = await fetch(exportEndpoint, owner);
	const download = await fetch(base + link.download_url);
	assert.equal(direct.status, 200);
	assert.match(direct.headers.get('content-disposition'), /^attachment; filename="novel_11_stats_\d{4}-\d{2}-\d{2}\.csv"$/);
	assert.equal(download.status, 200);
	assert.equal(download.headers.get('content-type'), 'text/csv; charset=utf-8');
	assert.equal(download.headers.get('content-disposition'), 'attachment; filename="novel_11_stats_90d.csv"');
	const csv = Buffer.from(await download.arrayBuffer());
	assert.deepEqual(csv, Buffer.from(await direct.arrayBuffer()));
	assert.ok(csv.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])));
	assert.match(csv.toString('utf8'), /2026-10-30,12,/);
	now += link.expires_in * 1000;
	assert.equal((await fetch(base + link.download_url)).status, 404);
});
