const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const {createReportServer} = require('../server/index.cjs');

function listen(server) {
	return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}
function request(port, route, options = {}) {
	return new Promise((resolve, reject) => {
		const req = http.request({host: '127.0.0.1', port, path: '/log-annual-report' + route, ...options}, res => {
			let body = '';
			res.on('data', c => body += c);
			res.on('end', () => resolve({status: res.statusCode, body: body ? JSON.parse(body) : null}));
		});
		req.on('error', reject);
		if (options.body) req.write(options.body);
		req.end();
	});
}

test('config health endpoint lists allowed parents', async () => {
	const server = createReportServer({allowedParents: 'null,http://127.0.0.1:9104'});
	const port = await listen(server);
	try {
		const res = await request(port, '/api/config');
		assert.equal(res.status, 200);
		assert.deepEqual(res.body.allowedParents, ['null', 'http://127.0.0.1:9104']);
	} finally { server.close(); }
});

test('session rejects malformed ticket and exchanges valid ticket once', async () => {
	let exchanges = 0;
	const server = createReportServer({
		authorize: async ticket => {
			exchanges++;
			assert.equal(ticket, 'Ab12Cd34');
			return {id: 7, name: '测试居民', isAdmin: false, jwt: 'jwt-token'};
		},
	});
	const port = await listen(server);
	try {
		const bad = await request(port, '/api/session', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({crossSiteToken: '!!'})});
		assert.equal(bad.status, 401);
		const ok = await request(port, '/api/session', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({crossSiteToken: 'Ab12Cd34'})});
		assert.equal(ok.status, 200);
		assert.equal(ok.body.user.id, 7);
		assert.ok(ok.body.token);
		const replay = await request(port, '/api/session', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({crossSiteToken: 'Ab12Cd34'})});
		assert.equal(replay.status, 401);
		assert.equal(exchanges, 1);
	} finally { server.close(); }
});

test('report requires session, validates year, proxies and caches', async () => {
	let calls = 0;
	const server = createReportServer({
		authorize: async () => ({id: 7, name: '测试居民', isAdmin: false, jwt: 'jwt-token'}),
		fetchReport: async (jwt, year) => {
			calls++;
			assert.equal(jwt, 'jwt-token');
			return {year, user: {name: '测试居民'}, reading: {books_touched: 3}};
		},
	});
	const port = await listen(server);
	try {
		const anon = await request(port, '/api/report?year=2026');
		assert.equal(anon.status, 401);
		const session = await request(port, '/api/session', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({crossSiteToken: 'Ab12Cd34'})});
		const auth = {Authorization: 'Bearer ' + session.body.token};
		const badYear = await request(port, '/api/report?year=1999', {headers: auth});
		assert.equal(badYear.status, 400);
		const ok = await request(port, '/api/report?year=2026', {headers: auth});
		assert.equal(ok.status, 200);
		assert.equal(ok.body.reading.books_touched, 3);
		const cached = await request(port, '/api/report?year=2026', {headers: auth});
		assert.equal(cached.status, 200);
		assert.equal(calls, 1);
		const refreshed = await request(port, '/api/report?year=2026&refresh=1', {headers: auth});
		assert.equal(refreshed.status, 200);
		assert.equal(calls, 2);
	} finally { server.close(); }
});

test('avatar proxy restricts hosts and serves image bytes', async () => {
	const server = createReportServer({
		fetchAvatar: async target => {
			assert.equal(target, 'http://storage.codesocean.top/image/1');
			return {type: 'image/jpeg', buf: Buffer.from([1, 2, 3])};
		},
	});
	const port = await listen(server);
	try {
		const evil = await request(port, '/api/avatar?url=' + encodeURIComponent('http://169.254.169.254/latest/meta-data'));
		assert.equal(evil.status, 403);
		const missing = await request(port, '/api/avatar');
		assert.equal(missing.status, 400);
		const ok = await new Promise((resolve, reject) => {
			http.get({host: '127.0.0.1', port, path: '/log-annual-report/api/avatar?url=' + encodeURIComponent('http://storage.codesocean.top/image/1')}, res => {
				const chunks = [];
				res.on('data', c => chunks.push(c));
				res.on('end', () => resolve({status: res.statusCode, type: res.headers['content-type'], body: Buffer.concat(chunks)}));
			}).on('error', reject);
		});
		assert.equal(ok.status, 200);
		assert.equal(ok.type, 'image/jpeg');
		assert.deepEqual([...ok.body], [1, 2, 3]);
	} finally { server.close(); }
});

test('static traversal is blocked and unknown api is 404', async () => {
	const server = createReportServer({});
	const port = await listen(server);
	try {
		const traversal = await request(port, '/%2e%2e/server/index.cjs');
		assert.ok([403, 404].includes(traversal.status), 'traversal must be blocked, got ' + traversal.status);
		assert.ok(!JSON.stringify(traversal.body || '').includes('createReportServer'));
		const unknown = await request(port, '/api/nope');
		assert.equal(unknown.status, 404);
	} finally { server.close(); }
});