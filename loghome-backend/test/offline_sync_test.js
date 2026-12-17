const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function route(file, name, following, globals) {
	const source = fs.readFileSync(path.join(__dirname, '../routes', file), 'utf8');
	const start = source.indexOf(`router.post('/${name}',`);
	const end = source.indexOf(following, start);
	assert.ok(start >= 0 && end > start);
	let callback;
	vm.runInNewContext(source.slice(start, end), {
		console, auth() {},
		router: { post: (_url, _auth, handler) => { callback = handler; } },
		...globals
	});
	return callback;
}

function response() {
	return {
		statusCode: 200, body: null,
		status(code) { this.statusCode = code; return this; },
		json(code, body) {
			if (body) this.statusCode = code;
			this.body = body || code;
		},
		end(body) { this.body = JSON.parse(body); }
	};
}

test('an older offline reading position cannot replace newer reading from another device', async () => {
	const writes = [];
	const previous = {
		last_article_id: 80, last_article_chapter: 12, last_page_idx: 4,
		updated_at: new Date('2026-03-17T12:00:00.000Z')
	};
	const handler = route('library.js', 'update_reading_progress', '// 获取图书馆首页标签', {
		PUBLIC_ARTICLE: '1',
		query: async () => [{ article_chapter: 1, article_type: 'richtext' }],
		withTransaction: work => work(async (sql, params) => {
			if (sql.includes('FROM users')) return [{ user_id: 7 }];
			if (sql.startsWith('SELECT')) return [previous];
			writes.push(params);
		})
	});
	const req = { user: [{ user_id: 7 }], body: { novel_id: 4, article_id: 20, page_idx: 1 } };
	const old = response();
	await handler({ ...req, body: { ...req.body, client_read_at: '2026-03-17T10:00:00.000Z' } }, old);
	assert.equal(old.body.ignored, true);
	assert.equal(old.body.progress.last_article_id, 80);
	assert.deepEqual(writes, []);
	const recent = response();
	await handler({ ...req, body: { ...req.body, client_read_at: '2026-03-17T12:01:00.000Z' } }, recent);
	assert.equal(recent.statusCode, 200);
	assert.equal(writes.length, 1);
	assert.equal(writes[0][0], 20);
});

test('a lost creation response can be retried without creating a second draft chapter', async () => {
	let creation;
	let inserts = 0;
	const handler = route('essays.js', 'add_article', "router.post('/modify_article',", {
		getCurrentUser: () => ({ user_id: 7 }),
		ensureRankBadgeSchema: async () => {},
		ensureOfflineDraftCreateSchema: async () => {},
		getNovelAccess: async () => ({}),
		canAddArticle: () => true,
		canPublish: () => false,
		getRestrictingActivityError: async () => null,
		isMangaArticleType: () => false,
		ensureArticleParagraphIds: value => value,
		calculateContentHash: () => 'hash',
		recordFirstPublication: async () => {},
		withTransaction: work => work(async (sql, params) => {
			if (sql.startsWith('SELECT novel_id')) return [{ novel_id: 10 }];
			if (sql.startsWith('SELECT c.novel_id')) return creation ? [creation] : [];
			if (sql.startsWith('SELECT COALESCE')) return [{ max_chapter: 3 }];
			if (sql.startsWith('SELECT article_chapter')) {
				assert.equal(params[0], 15);
				assert.equal(params[1], 10);
				return [{ article_chapter: 1 }];
			}
			if (sql.startsWith('SELECT MIN')) return [{ position: 3 }];
			if (sql.startsWith('INSERT INTO articles')) {
				inserts++;
				assert.equal(params[4], 3);
				assert.equal(params[6], 1);
				return { insertId: 41 };
			}
			if (sql.startsWith('INSERT INTO offline_draft_creations')) {
				creation = { novel_id: params[2], article_id: params[3], deleted: 0 };
			}
			return [];
		})
	});
	const req = () => ({ body: {
		id: 10, title: 'Offline draft', content: '[]', article_type: 'richtext',
		is_draft: 1, offline_create_key: 'a'.repeat(32), offline_volume_id: 15
	} });
	const initial = response();
	const retry = response();
	await handler(req(), initial);
	await handler(req(), retry);
	assert.equal(initial.body.insertId, 41);
	assert.equal(retry.body.insertId, 41);
	assert.equal(retry.body.replayed, true);
	assert.equal(inserts, 1);
});
