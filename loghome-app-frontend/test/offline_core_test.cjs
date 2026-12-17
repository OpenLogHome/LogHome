const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

function library(file, names, globals) {
	const source = fs.readFileSync(path.join(__dirname, '../lib', file), 'utf8')
		.replace(/^import .+;\n/gm, '').replace(/^export /gm, '');
	const context = vm.createContext({ Blob, crypto: webcrypto, ...globals, exports: {} });
	vm.runInContext(source + '\nObject.assign(exports, {' + names.join(',') + '});', context);
	return context.exports;
}

function readerFixture(articles, progress, network = {}) {
	const published = articles.map(article => ({ ...article, novel_id: 7, article_type: 'richtext' }));
	const downloads = [];
	const offlineDB = {
		downloads: {
			where: () => ({ equals: () => ({ toArray: async () => downloads }) }),
			put: async record => downloads.push(record)
		},
		downloadImages: { get: async () => null, bulkPut: async () => {} },
		readingProgress: { get: async () => progress },
		transaction: async (...args) => args.at(-1)()
	};
	const lib = library('offlineReader.js', ['getOfflineReaderUrl', 'downloadReaderChapter'], {
		articleDB: { articles: { where: () => ({ anyOf: () => ({ toArray: async () => published }) }) } },
		offlineDB, imgDB: { imgs: { get: async () => null } }, axios: network,
		localAccountId: () => 10, getReaderMode: () => 'text',
		buildReaderUrl: (mode, { articleId, local }) => `${mode}/${articleId}?local=${Number(local)}`
	});
	return { ...lib, downloads };
}

test('sparse cached chapters resume by chapter ID or by the old chapter number', async () => {
	const articles = [{ article_id: 82, article_chapter: 12 }, { article_id: 95, article_chapter: 20 }];
	for (const progress of [{ article_id: 82 }, { article_chapter: 12 }]) {
		const fixture = readerFixture(articles, progress);
		assert.equal(await fixture.getOfflineReaderUrl(7), 'text/82?local=1');
		assert.equal(await fixture.getOfflineReaderUrl(7, 1234), '');
	}
	assert.equal(await readerFixture(articles, { article_chapter: 16 }).getOfflineReaderUrl(7), 'text/95?local=1');
});

test('an explicit download is committed only when all required illustrations are present', async () => {
	const article = {
		article_id: 82, article_chapter: 12, novel_id: 7, article_type: 'richtext',
		content: JSON.stringify([{ type: 'image', img: 'https://example.invalid/illustration.png' }])
	};
	let imageFails = true;
	const fixture = readerFixture([], null, { get: async url => {
		if (url.endsWith('/get_article')) return { data: [article] };
		if (imageFails) throw new Error('Offline');
		return { data: new Blob(['fixture'], { type: 'image/png' }) };
	} });
	await assert.rejects(fixture.downloadReaderChapter('https://example.invalid', { novel_id: 7 }, 82));
	assert.equal(fixture.downloads.length, 0);
	imageFails = false;
	await fixture.downloadReaderChapter('https://example.invalid', { novel_id: 7 }, 82);
	assert.equal(fixture.downloads[0].article_id, 82);
	assert.equal(fixture.downloads[0].urls.length, 1);
});

test('a download whose queue ownership has changed cannot commit a chapter', async () => {
	const article = { article_id: 82, novel_id: 7, article_type: 'richtext', content: '[]' };
	const fixture = readerFixture([], null, { get: async () => ({ data: [article] }) });
	await assert.rejects(fixture.downloadReaderChapter('https://example.invalid', { novel_id: 7 }, 82, undefined, async () => {
		throw new Error('Download ownership changed');
	}), /Download ownership changed/);
	assert.equal(fixture.downloads.length, 0);
});

test('local identity survives a token refusal, while explicit logout hides private snapshots', () => {
	const values = new Map();
	const session = library('offlineSession.js', ['localAccountId', 'readAccountSnapshot', 'writeAccountSnapshot', 'forgetLocalAccount'], {
		localStorage: {
			getItem: key => values.get(key) ?? null,
			setItem: (key, value) => values.set(key, value),
			removeItem: key => values.delete(key)
		}
	});
	values.set('token', JSON.stringify({ id: 7, tk: 'fixture' }));
	assert.equal(session.localAccountId(), 7);
	session.writeAccountSnapshot('profile', { user_id: 7 });
	values.delete('token');
	assert.equal(session.readAccountSnapshot('profile').user_id, 7);
	session.forgetLocalAccount();
	assert.equal(session.readAccountSnapshot('profile'), null);
	values.set('token', JSON.stringify({ id: 8, tk: 'different' }));
	assert.equal(session.readAccountSnapshot('profile'), null);
});

test('favorites can recover from an unreachable API and survive a failed refresh offline', async () => {
	let account = 7;
	const snapshots = new Map();
	const connection = { status: 'unreachable' };
	let response = [{ novel_id: 12, name: 'Saved book', picUrl: 'cover.png', full_description: 'Large payload' }];
	let calls = 0;
	const favorites = library('offlineFavorites.js', ['getCachedFavorites', 'refreshFavorites'], {
		connection,
		localAccountId: () => account,
		onlineSession: () => ({ userId: account, token: 'fixture' }),
		readAccountSnapshot: (_name, userId) => snapshots.get(userId),
		writeAccountSnapshot: (_name, books, userId) => snapshots.set(userId, books),
		axios: { get: async () => { calls++; return { data: response }; } }
	});
	const baseUrl = 'https://example.invalid';
	assert.equal(favorites.getCachedFavorites(), null);
	await Promise.all([favorites.refreshFavorites(baseUrl), favorites.refreshFavorites(baseUrl)]);
	assert.equal(calls, 1);
	assert.equal(favorites.getCachedFavorites()[0].name, 'Saved book');
	assert.equal(favorites.getCachedFavorites()[0].full_description, undefined);
	response = { status: 'bad response' };
	await favorites.refreshFavorites(baseUrl);
	connection.status = 'offline';
	assert.equal(await favorites.refreshFavorites(baseUrl), null);
	assert.equal(calls, 2);
	assert.equal(favorites.getCachedFavorites()[0].novel_id, 12);
	account = 8;
	assert.equal(favorites.getCachedFavorites(), null);
	connection.status = 'online';
	response = [];
	await favorites.refreshFavorites(baseUrl);
	assert.equal(favorites.getCachedFavorites().length, 0);
	account = 7;
	assert.equal(favorites.getCachedFavorites()[0].novel_id, 12);
});

test('the app-level queue uploads existing edits and creates offline chapters as drafts', async () => {
	const remote = { article_id: 42, novel_id: 7, title: 'Cloud', content: '[]', content_hash: 'old', current_access: { can_edit_draft: true } };
	const comparison = library('offlineWriter.js', ['compareOfflineDraft', 'writerBaseVersion'], {
		areLegacyContentsEquivalent: (a, b) => a === b
	});
	const original = { user_id: 3, article_id: 42, novel_id: 7, title: 'Edited offline', content: '[1]', pending: true,
		baseVersion: comparison.writerBaseVersion({ ...remote, updated_at: 'before reconnect' }) };
	const drafts = [original, { ...original, article_id: 43, baseVersion: 'stale' },
		{ ...original, article_id: -9, create_key: 'stable-key', volume_id: 5 },
		{ ...original, article_id: 44, user_id: 4 }];
	const connection = { status: 'offline' };
	let supported = false;
	const acknowledged = [], conflicts = [], calls = [], events = [];
	const sync = library('offlineDraftSync.js', ['flushOfflineDrafts'], {
		connection, supportsOfflineSync: async () => supported, onlineSession: () => ({ userId: 3, token: 'fixture' }),
		isConnectivityError: () => false,
		offlineDB: { writerDrafts: { where: () => ({ equals: userId => ({ filter: filter => ({
			toArray: async () => drafts.filter(draft => draft.user_id === userId && filter(draft))
		}) }) }) } },
		writerArticleDB: { articles: { add: async () => {} } },
		withOfflineDraftSyncLock: async (userId, id, work) => work(drafts.find(draft => draft.user_id === userId && draft.article_id === id)),
		acknowledgeOfflineDraft: async draft => { acknowledged.push(draft.article_id); return 1; },
		acknowledgeOfflineWriterRevision: async draft => { acknowledged.push(draft.article_id); return true; },
		flagOfflineDraftConflict: async draft => conflicts.push(draft.article_id),
		beginOfflineDraftCreation: async draft => ({ title: draft.title, content: draft.content, volumeId: draft.volume_id }),
		...comparison, getWriterSnapshot: async () => null,
		saveWriterSnapshot: async () => {}, markWriterSyncSynced: () => {},
		buildClientSyncTime: () => '20261129234000', getServerTime: async () => null,
		notifyOfflineDraftsChanged: (userId, novelIds) => events.push({ userId, novelIds }),
		axios: { get: async () => ({ data: remote }), post: async (url, body) => {
			calls.push({ url, body });
			return { data: url.endsWith('add_article') ? { insertId: 91 } : { writer_snapshot: { content_hash: 'new' } } };
		} }
	});
	const baseUrl = 'https://example.invalid';
	await sync.flushOfflineDrafts(baseUrl);
	connection.status = 'online';
	await sync.flushOfflineDrafts(baseUrl);
	assert.equal(calls.length, 0, 'no writes while offline or when the server capability is absent');
	supported = true;
	await Promise.all([sync.flushOfflineDrafts(baseUrl), sync.flushOfflineDrafts(baseUrl)]);
	assert.deepEqual(acknowledged, [42, -9]);
	assert.deepEqual(conflicts, [43]);
	const uploads = calls.filter(({ url }) => url.endsWith('upload_article_writer'));
	assert.equal(uploads.length, 1);
	assert.equal(uploads[0].body.base_writer.content_hash, 'old');
	assert.equal(calls.filter(({ url }) => url.endsWith('release_article_edit_lock')).length, 2);
	assert.equal(calls.find(({ url }) => url.endsWith('claim_article_edit_lock')).body.if_available, true);
	const creation = calls.find(({ url }) => url.endsWith('add_article')).body;
	assert.equal(creation.is_draft, 1);
	assert.equal(creation.offline_create_key, 'stable-key');
	assert.equal(creation.offline_volume_id, 5);
	assert.equal(events[0].userId, 3);
});

test('legacy conflicted drafts can retry against the same content without overriding a changed cloud version', () => {
	const { compareOfflineDraft, writerBaseVersion } = library('offlineWriter.js', ['compareOfflineDraft', 'writerBaseVersion'], {
		areLegacyContentsEquivalent: (a, b) => JSON.parse(a)[0].value === JSON.parse(b)[0].value
	});
	const previous = { title: 'Chapter', content: '[{"type":"text","value":"base"}]', updated_at: '2026-10-01' };
	const baseVersion = writerBaseVersion('no data', previous);
	const snapshot = { article: previous, baseVersion };
	const draft = { title: 'Chapter', content: '[{"type":"text","value":"offline edit"}]', baseVersion, conflict: true };
	const cloud = { ...previous, updated_at: '2026-10-02', content_hash: 'normalized', content: '[{"type":"text","value":"base","id":12}]' };
	assert.equal(compareOfflineDraft(draft, 'no data', { ...previous, updated_at: '2026-10-02' }, snapshot), 'upload');
	assert.equal(compareOfflineDraft(draft, cloud, null, snapshot), 'upload');
	assert.equal(compareOfflineDraft(draft, cloud, null, { ...snapshot, baseVersion: 'unrelated' }), 'conflict');
	assert.equal(compareOfflineDraft(draft, { ...cloud, title: 'New title' }, null, snapshot), 'conflict');
	assert.equal(compareOfflineDraft(draft, { ...cloud, content: '[{"type":"text","value":"cloud edit"}]' }, null, snapshot), 'conflict');
	assert.equal(compareOfflineDraft({ ...draft, baseVersion: '' }, cloud, null, snapshot), 'conflict');
	assert.equal(compareOfflineDraft(draft, { ...cloud, content: draft.content }, null, snapshot), 'synced');
});

test('a conflict decision expires when either the local or reviewed cloud revision changes', () => {
	const { offlineDraftChoiceMatches } = library('offlineWriter.js', ['offlineDraftChoiceMatches']);
	const choice = { localRevision: 90, remoteVersion: 'cloud snapshot' };
	assert.equal(offlineDraftChoiceMatches(choice, { updated_at: 90 }, 'cloud snapshot'), true);
	assert.equal(offlineDraftChoiceMatches(choice, { updated_at: 91 }, 'cloud snapshot'), false);
	assert.equal(offlineDraftChoiceMatches(choice, { updated_at: 90 }, 'a newer snapshot'), false);
	assert.equal(offlineDraftChoiceMatches(null, { updated_at: 90 }, 'cloud snapshot'), false);
});

test('retrying chapter creation keeps its first payload and retains locally newer edits', async () => {
	const rows = new Map();
	const key = value => Array.isArray(value) ? value.join(':') : [value.user_id, value.article_id].join(':');
	const table = {
		get: async id => rows.get(key(id)),
		add: async draft => rows.set(key(draft), draft),
		put: async draft => rows.set(key(draft), draft),
		update: async (id, values) => rows.set(key(id), { ...rows.get(key(id)), ...values }),
		where: () => ({ equals: id => ({ filter: predicate => ({ delete: async () => {
			if (!rows.get(key(id)) || !predicate(rows.get(key(id)))) return 0;
			rows.delete(key(id));
			return 1;
		} }) }) })
	};
	const db = { writerDrafts: table, transaction: async (...args) => args.at(-1)() };
	const lib = library('offlineWriter.js', [
		'createOfflineDraft', 'beginOfflineDraftCreation', 'saveOfflineDraft', 'getOfflineDraft', 'acknowledgeOfflineDraft'
	], { offlineDB: db });
	const first = await lib.createOfflineDraft(7, 18, 'Draft', 'first body');
	assert.ok(first.article_id < 0);
	assert.equal((await lib.beginOfflineDraftCreation(first)).content, 'first body');
	const newer = await lib.saveOfflineDraft(7, { ...first, content: 'newer body' });
	assert.equal((await lib.saveOfflineDraft(7, { ...first, content: 'newer body' })).updated_at, newer.updated_at);
	assert.equal((await lib.beginOfflineDraftCreation(first)).content, 'first body');
	assert.equal(await lib.acknowledgeOfflineDraft(first), 0);
	assert.equal((await lib.getOfflineDraft(7, first.article_id)).content, 'newer body');
	assert.equal(await lib.getOfflineDraft(8, first.article_id), undefined);
});

test('a backend without the offline sync protocol keeps drafts and progress local', async () => {
	let checks = 0;
	let enabled = false;
	let time = 100000;
	const missing = { response: { status: 404 } };
	const { supportsOfflineSync } = library('connectivity.js', ['supportsOfflineSync'], {
		Vue: { observable: value => value },
		navigator: { onLine: true },
		Date: { now: () => time },
		axios: {
			isCancel: () => false,
			get: async () => {
				checks++;
				if (!enabled) throw missing;
				return { data: { version: 1 } };
			}
		}
	});
	assert.equal(await supportsOfflineSync('https://example.invalid'), false);
	assert.equal(await supportsOfflineSync('https://example.invalid'), false);
	assert.equal(checks, 1);
	enabled = true;
	time += 60001;
	assert.equal(await supportsOfflineSync('https://example.invalid'), true);
});

test('the normal chapter catalog overlays saved edits and groups new chapters under the chosen volume', () => {
	const { mergeWriterCatalog } = library('offlineWriter.js', ['mergeWriterCatalog']);
	const cloud = [
		{ article_id: 10, article_type: 'spliter', article_chapter: 1, title: 'Volume one' },
		{ article_id: 11, article_type: 'richtext', article_chapter: 2, title: 'Cloud title' },
		{ article_id: 12, article_type: 'spliter', article_chapter: 3, title: 'Volume two' },
		{ article_id: 13, article_type: 'richtext', article_chapter: 4, title: 'Chapter two' }
	];
	const edited = { article_id: 11, title: 'Title edited offline', pending: true };
	const created = { article_id: -7, article_type: 'richtext', volume_id: 10, title: 'New local chapter', pending: true };
	const orphan = { article_id: 9, article_type: 'richtext', title: 'Pending without a catalog row', pending: true };
	const rows = mergeWriterCatalog(cloud, [edited, created, orphan]);
	assert.deepEqual(Array.from(rows, row => row.article_id), [10, 11, -7, 12, 13, 9]);
	assert.equal(rows[1].title, edited.title);
	assert.equal(rows[1].localDraft, edited);
	assert.equal(rows[2].offlineLocal, true);
	assert.equal(rows[2].localDraft, created);
	assert.equal(rows[5].localDraft, orphan);
	assert.equal(cloud[1].title, 'Cloud title');
});

test('the normal chapter catalog keeps volumes and exposes cached chapters missing from its snapshot', () => {
	const { mergeReaderCatalog } = library('offlineReader.js', ['mergeReaderCatalog']);
	const catalog = [
		{ article_id: 1, article_chapter: 1, article_type: 'spliter' },
		{ article_id: 2, article_chapter: 2, title: 'Current title' },
		{ article_id: 6, article_chapter: 6 }
	];
	const local = [{ article_id: 2, article_chapter: 2, title: 'Older title' }, { article_id: 4, article_chapter: 4 }];
	const result = mergeReaderCatalog(catalog, local);
	assert.deepEqual(Array.from(result, row => row.article_id), [1, 2, 4, 6]);
	assert.equal(result[1].title, 'Current title');
});

test('books with downloaded chapters stay reachable in ordinary reading history', async () => {
	const { getLocalShelfBooks, mergeShelfHistory } = library('offlineReader.js', ['getLocalShelfBooks', 'mergeShelfHistory'], {
		articleDB: {
			novels: { get: async id => ({ novel_id: id, name: 'Recently read' }) },
			articles: { where: () => ({ anyOf: () => ({ and: () => ({ count: async () => 1 }) }) }) }
		},
		offlineDB: {
			downloads: {
				orderBy: () => ({ uniqueKeys: async () => [4] }),
				where: () => ({ equals: () => ({ first: async () => ({ novel: { novel_id: 4, name: 'Download-only' } }) }) })
			},
			readingProgress: { where: () => ({ equals: user => {
				assert.equal(user, 12);
				return { toArray: async () => [{ novel_id: 7, read_at: 1 }] };
			} }) }
		}
	});
	const found = await getLocalShelfBooks(12);
	const merged = mergeShelfHistory([{ novel_id: '7', name: 'Server history' }], found);
	assert.deepEqual(Array.from(merged, book => book.name), ['Server history', 'Download-only']);
});

test('connectivity tolerates single blips and telemetry timeouts, while honoring true offline immediately', async () => {
	let reqInterceptor, resSuccess, resError;
	const listeners = new Map();
	const lib = library('connectivity.js', ['connection', 'installConnectivity', 'isConnectivityError', 'UNREACHABLE_FAILURE_THRESHOLD'], {
		Vue: { observable: value => value },
		navigator: { onLine: true },
		window: {
			addEventListener: (name, fn) => listeners.set(name, fn),
			jsBridge: null
		},
		axios: {
			isCancel: () => false,
			interceptors: {
				request: { use: fn => { reqInterceptor = fn; } },
				response: { use: (ok, fail) => { resSuccess = ok; resError = fail; } }
			}
		}
	});
	lib.installConnectivity('https://api.example.invalid');
	assert.equal(lib.connection.status, 'online');
	assert.equal(lib.UNREACHABLE_FAILURE_THRESHOLD, 2);

	// Telemetry / server-time failure must not degrade global connectivity.
	const telemetryCfg = reqInterceptor({ url: 'https://api.example.invalid/app/get_server_time', loghomeIgnoreConnectivity: true });
	await assert.rejects(() => resError({ config: telemetryCfg }));
	await assert.rejects(() => resError({ config: reqInterceptor({ url: 'https://api.example.invalid/treePlant/report_exp_activity', loghomeIgnoreConnectivity: true }) }));
	assert.equal(lib.connection.status, 'online');

	// A single transient API timeout does not immediately mark the whole app unreachable.
	await assert.rejects(() => resError({ config: reqInterceptor({ url: 'https://api.example.invalid/essays/upload_article_writer' }) }));
	assert.equal(lib.connection.status, 'online');

	// Second consecutive failure marks unreachable.
	await assert.rejects(() => resError({ config: reqInterceptor({ url: 'https://api.example.invalid/essays/upload_article_writer' }) }));
	assert.equal(lib.connection.status, 'unreachable');

	// Any successful API response immediately restores online status.
	resSuccess({ config: reqInterceptor({ url: 'https://api.example.invalid/users/heartBeat' }), data: {} });
	assert.equal(lib.connection.status, 'online');

	// Native network offline event immediately marks offline.
	listeners.get('loghomeNetworkChange')({ detail: { online: false } });
	assert.equal(lib.connection.status, 'offline');
	listeners.get('loghomeNetworkChange')({ detail: { online: true } });
	assert.equal(lib.connection.status, 'online');
});

function loadChapterEditorDefinition() {
	const compiler = require('vue/compiler-sfc');
	const parser = require('@babel/parser');
	const editorFile = path.resolve(__dirname, '../pages/writers/chapterEditorNew.vue');
	const source = fs.readFileSync(editorFile, 'utf8');
	const parsed = compiler.parse({ source, filename: editorFile });
	const descriptor = parsed.descriptor || parsed;
	const script = descriptor.script.content;
	const ast = parser.parse(script, { sourceType: 'module' });
	const component = ast.program.body.find(node => node.type === 'ExportDefaultDeclaration').declaration;
	return { compiler, editorFile, source, descriptor, script, component };
}

test('chapterEditorNew compiles without bottom local-draft-bar and puts offline status capsule first', () => {
	const { compiler, editorFile, source, descriptor, script, component } = loadChapterEditorDefinition();
	const compiled = compiler.compileTemplate({
		source: descriptor.template.content,
		filename: editorFile,
		id: 'chapter-editor-new-offline-capsule'
	});
	assert.deepEqual(compiled.errors, []);
	assert.ok(!descriptor.template.content.includes('local-draft-bar'), 'bottom local-draft-bar must be removed');
	assert.ok(!source.includes('.local-draft-bar'), 'bottom local-draft-bar CSS must be removed');
	const titleInputTag = descriptor.template.content.match(/<input[\s\S]*?class="input chapterTitleInput"[\s\S]*?\/>/);
	assert.ok(titleInputTag && !titleInputTag[0].includes('disabled'), 'title input must not be disabled during sync');
	assert.ok(!script.includes('setEditable(false'), 'editor must never setEditable(false) during sync');

	const computedNode = component.properties.find(node => node.key.name === 'computed');
	const globals = {
		STATUS_CAPSULE_DEFINITIONS: {
			wordCount: { id: 'wordCount', className: 'textCount' },
			sync: { id: 'sync', className: 'saveNotify' },
			writingSpeed: { id: 'writingSpeed', className: 'writingSpeed' }
		},
		normalizeStatusCapsuleIds: ids => ids
	};
	const computed = vm.runInNewContext(`(${script.slice(computedNode.value.start, computedNode.value.end)})`, globals);
	const vmState = {
		localEditing: false,
		offlineInitError: false,
		offlineConflict: false,
		offlineSyncing: false,
		offlineSaveState: '',
		chapterId: 12,
		$offlineState: { status: 'online' },
		$t: key => key,
		writerSettings: { statusCapsuleIds: ['wordCount', 'sync', 'writingSpeed'] }
	};
	for (const name of ['showOfflineStatusCapsule', 'offlineStatusTone', 'visibleStatusCapsules', 'canShowOfflineSyncAction', 'offlineCapsuleShortText']) {
		Object.defineProperty(vmState, name, { get: () => computed[name].call(vmState), enumerable: true });
	}

	assert.deepEqual(Array.from(vmState.visibleStatusCapsules, c => c.id), ['wordCount', 'sync', 'writingSpeed']);

	vmState.localEditing = true;
	vmState.offlineSaveState = 'offline.draftPending';
	assert.deepEqual(
		Array.from(vmState.visibleStatusCapsules, c => c.id),
		['offlineStatus', 'wordCount', 'writingSpeed'],
		'offlineStatus capsule must be at index 0 and replace regular sync capsule'
	);
	assert.equal(vmState.offlineCapsuleShortText, 'offline.pendingShort');
	assert.equal(vmState.canShowOfflineSyncAction, true);

	vmState.$offlineState.status = 'offline';
	assert.equal(vmState.offlineCapsuleShortText, 'offline.capsule.savedOffline');
	assert.equal(vmState.canShowOfflineSyncAction, false);
});

test('transient online upload failures stay in quiet reconnecting mode while non-blocking offline sync preserves typing and promotes negative IDs in-place', async () => {
	const { script, component } = loadChapterEditorDefinition();
	const methodsNode = component.properties.find(node => node.key.name === 'methods');
	const savedDrafts = new Map();
	const snapshots = new Map();
	const syncStates = new Map();
	const timers = new Map();
	const postCalls = [];
	const redirects = [];
	let timerSeq = 0;
	let nowMs = 1_700_000_000_000;
	let serverTimeCalls = 0;
	let failUpload = true;
	let remoteWriter = {
		article_id: 10, novel_id: 2, title: 'Ch1', content: '["base"]', content_hash: 'hash-base',
		current_access: { access_role: 'owner', can_edit_draft: true, can_publish: true }
	};

	const { writerBaseVersion, compareOfflineDraft, sameWriterContent, offlineDraftChoiceMatches } = library(
		'offlineWriter.js',
		['writerBaseVersion', 'compareOfflineDraft', 'sameWriterContent', 'offlineDraftChoiceMatches'],
		{ areLegacyContentsEquivalent: (a, b) => a === b }
	);

	const globals = {
		Date: Object.assign(function (...args) {
			return args.length ? new Date(...args) : new Date(nowMs);
		}, { now: () => nowMs }),
		Math, Number, String, Boolean, Array, Object, Promise, RegExp, Error,
		INPUT_SYNC_DELAY_MS: 350,
		OFFLINE_SYNC_RETRY_MS: 15000,
		OFFLINE_SYNC_UNAVAILABLE_RETRY_MS: 60000,
		OFFLINE_AUTO_SYNC_IDLE_MS: 2000,
		OFFLINE_FALLBACK_RECONNECT_ATTEMPTS: 3,
		SERVER_TIME_CACHE_TTL_MS: 60000,
		EDIT_LOCK_HEARTBEAT_MS: 30000,
		LOCK_RECONNECT_DELAYS_MS: [2000, 5000, 10000],
		DEFINITE_LOCK_CONFLICT_CODES: ['lock_taken'],
		setTimeout: (fn, delay) => { const id = ++timerSeq; timers.set(id, { fn, delay }); return id; },
		clearTimeout: id => timers.delete(id),
		setInterval: () => ++timerSeq,
		clearInterval: () => {},
		uni: { redirectTo: opts => redirects.push(opts), showToast() {}, hideLoading() {} },
		window: {
			location: { href: 'https://app.invalid/#/pages/writers/chapterEditorNew?id=-77&local=1' },
			history: { state: null, replaceState(_s, _t, url) { globals.window.location.href = url; } }
		},
		document: { visibilityState: 'visible' },
		axios: {
			post: async (url, body) => {
				postCalls.push({ url, body });
				if (url.endsWith('/upload_article_writer') && failUpload) {
					throw new Error('Network timeout');
				}
				if (url.endsWith('/add_article')) {
					return { data: { insertId: 305 } };
				}
				if (url.endsWith('/claim_article_edit_lock')) {
					return { data: { lock: { session_id: 'sess-1', user_id: 7 } } };
				}
				const marker = { content_hash: 'hash-' + body.content, create_time: '20261217120000', updated_at: '2026-12-17T04:00:00Z' };
				if (url.endsWith('/upload_article_writer')) {
					remoteWriter = { ...remoteWriter, title: body.title, content: body.content, ...marker };
				}
				return { data: { writer_snapshot: marker } };
			},
			get: async () => ({
				data: { ...remoteWriter }
			})
		},
		isConnectivityError: err => !err?.response,
		isOffline: () => false,
		supportsOfflineSync: async () => true,
		localAccountId: () => 7,
		writerSessionMatches: userId => userId === 7,
		writerBaseVersion,
		compareOfflineDraft,
		sameWriterContent,
		offlineDraftChoiceMatches,
		normalizeLegacyContentForStorage: text => text,
		buildClientSyncTime: () => '20261217120000',
		getServerTime: async () => { serverTimeCalls += 1; return '20261217120000'; },
		saveOfflineDraft: async (userId, article, { baseVersion = '' } = {}) => {
			const prev = savedDrafts.get(article.article_id);
			const row = {
				...prev, user_id: userId, article_id: Number(article.article_id), novel_id: Number(article.novel_id || 2),
				title: article.title, content: article.content, baseVersion: prev?.baseVersion ?? baseVersion,
				pending: true, conflict: false, updated_at: ++nowMs
			};
			savedDrafts.set(row.article_id, row);
			return row;
		},
		getOfflineDraft: async (_userId, id) => savedDrafts.get(Number(id)) || null,
		acknowledgeOfflineDraft: async draft => {
			const cur = savedDrafts.get(Number(draft.article_id));
			if (cur && cur.updated_at === draft.updated_at) {
				savedDrafts.delete(Number(draft.article_id));
				return 1;
			}
			return 0;
		},
		acknowledgeOfflineWriterRevision: async (draft, baseVersion) => {
			const cur = savedDrafts.get(Number(draft.article_id));
			if (cur && cur.updated_at === draft.updated_at) {
				savedDrafts.delete(Number(draft.article_id));
				return true;
			}
			if (cur) savedDrafts.set(cur.article_id, { ...cur, baseVersion, conflict: false });
			return false;
		},
		withOfflineDraftSyncLock: async (_userId, id, fn) => {
			const cur = savedDrafts.get(Number(id));
			if (cur) return fn(cur);
		},
		beginOfflineDraftCreation: async draft => ({ title: draft.title, content: draft.content, volumeId: 0 }),
		saveWriterSnapshot: async (_userId, article, baseVersion) => snapshots.set(Number(article.article_id), { article, baseVersion }),
		getWriterSnapshot: async (_userId, id) => snapshots.get(Number(id)) || null,
		notifyOfflineDraftsChanged: () => {},
		flagOfflineDraftConflict: async () => {},
		writerArticleDB: { articles: { add: async () => {} } },
		readWriterSyncState: (_u, id) => syncStates.get(id) || null,
		clearWriterSyncState: (_u, id) => syncStates.delete(id),
		isWriterSyncStatePending: s => Boolean(s && s.status === 'pending'),
		markWriterSyncPending: s => { const next = { status: 'pending', last_error: s.lastError || '' }; syncStates.set(s.articleId, next); return next; },
		markWriterSyncSynced: s => { const next = { status: 'synced', last_error: '' }; syncStates.set(s.articleId, next); return next; },
		markWriterSyncInvalidated: s => { const next = { status: 'invalidated', last_error: s.lastError || '' }; syncStates.set(s.articleId, next); return next; }
	};

	const methods = vm.runInNewContext(`(${script.slice(methodsNode.value.start, methodsNode.value.end)})`, globals);
	let setEditableCalls = 0;
	const state = {
		$baseUrl: 'https://api.example.invalid',
		$offlineState: { status: 'online' },
		$t: key => key,
		chapterId: 10,
		currentUserId: 7,
		editSessionId: 'sess-1',
		loadComplete: true,
		publishHandoffActive: false,
		leaveFinalized: false,
		isRealtimeCollaboration: false,
		localEditing: false,
		offlineSyncing: false,
		offlineConflict: false,
		offlineSaveState: '',
		offlineBaseVersion: writerBaseVersion({ title: 'Ch1', content: '["base"]', content_hash: 'hash-base' }),
		offlineSyncRetryTimer: null,
		offlineAutoSyncTimer: null,
		offlineSyncRetryAttempts: 0,
		lastLocalDraftRevision: 0,
		quietOfflineBackupDraft: null,
		serverTimeOffsetMs: 0,
		serverTimeSyncedAt: 0,
		lockState: 'active',
		lockReconnectAttempts: 0,
		lockReconnectInFlight: false,
		lockReconnectTimer: null,
		hasNewInput: true,
		contentVersion: 1,
		lastInputTime: new Date(nowMs - 5000),
		article: { article_id: 10, novel_id: 2, novel_info: { novel_id: 2 }, title: 'Ch1', content: '["edit-1"]' },
		editorAccess: { access_role: 'owner', can_edit_draft: true, can_publish: true },
		editor: { setEditable() { setEditableCalls += 1; } },
		getAuthToken: () => 'tk'
	};
	for (const [name, fn] of Object.entries(methods)) state[name] = fn.bind(state);
	state.getAuthToken = () => 'tk';
	state.normalizeCurrentArticleContentForStorage = () => {};
	state.shouldSuppressEditorSyncForCompletedPublish = () => false;
	state.saveLocalArticle = async () => {};
	state.slowSaveLocalArticle = async () => {};
	state.startWritingTimer = () => {};
	state.updateSaveNotify = () => { state.refreshSaveNotifyText(); };

	// 1. Server time is fetched once and cached on subsequent calls within 60s.
	await state.getCurrentSyncTime();
	await state.getCurrentSyncTime();
	assert.equal(serverTimeCalls, 1);

	// 2. Single transient upload timeout stays in online reconnecting mode with a quiet safety backup.
	await state.flushDraftToCloud({ isFastSave: true, forceSlowSave: false, waitForBusy: false });
	assert.equal(state.localEditing, false, 'single transient blip must not switch to localEditing');
	assert.equal(state.lockState, 'reconnecting');
	assert.equal(state.saveNotifyText, 'writer.chapter.networkLocalSaved');
	assert.ok(savedDrafts.has(10), 'quiet offline backup is persisted for crash safety');

	// Recovering online upload clears the quiet offline backup.
	failUpload = false;
	state.lockState = 'active';
	await state.flushDraftToCloud({ isFastSave: true, forceSlowSave: false, waitForBusy: false });
	assert.equal(savedDrafts.has(10), false, 'quiet backup is cleaned up once online upload succeeds');

	// 3. Automatic offline sync defers while typing and never calls editor.setEditable.
	state.localEditing = true;
	state.article.content = '["offline-edit"]';
	state.contentVersion = 2;
	state.hasNewInput = true;
	await state.persistOfflineDraft();
	state.lastInputTime = new Date(nowMs - 300); // actively typing 300ms ago
	timers.clear();
	await state.syncOfflineDraft({ recheckConflict: true, manual: false });
	assert.equal(state.localEditing, true, 'auto-sync must defer while author is actively typing');
	assert.ok(state.offlineAutoSyncTimer, 'idle auto-sync timer is scheduled');

	// Once author pauses > 2s, sync completes silently without disabling editor, even if new input arrives mid-upload.
	nowMs += 3000;
	const origUpload = state.uploadArticleWriter;
	state.uploadArticleWriter = async (...args) => {
		const res = await origUpload(...args);
		// Simulate author typing a character while upload was in flight!
		state.article.content = '["offline-edit-plus-more"]';
		state.hasNewInput = true;
		state.contentVersion += 1;
		return res;
	};
	await state.syncOfflineDraft({ recheckConflict: true, manual: false });
	state.uploadArticleWriter = origUpload;
	assert.equal(setEditableCalls, 0, 'editor.setEditable must never be called');
	assert.equal(state.localEditing, false, 'offline mode exits cleanly after upload');
	assert.equal(state.hasNewInput, true, 'concurrent keystrokes typed during sync remain queued for normal cloud save');

	// 4. Offline-created chapter (chapterId < 0) promotes in-place without uni.redirectTo.
	state.chapterId = -77;
	state.localEditing = true;
	state.hasNewInput = false;
	state.lastInputTime = new Date(nowMs - 5000);
	state.article = { article_id: -77, novel_id: 2, novel_info: { novel_id: 2 }, title: 'New Offline', content: '["created"]', create_key: 'ck-1' };
	savedDrafts.set(-77, {
		user_id: 7, article_id: -77, novel_id: 2, create_key: 'ck-1',
		title: 'New Offline', content: '["created"]', pending: true, conflict: false, updated_at: nowMs
	});
	await state.syncOfflineDraft({ manual: true });
	assert.equal(redirects.length, 0, 'must not call uni.redirectTo and tear down editor/keyboard');
	assert.equal(state.chapterId, 305, 'chapterId promoted in-place');
	assert.equal(state.article.article_id, 305);
	assert.equal(state.localEditing, false);
	assert.match(globals.window.location.href, /id=305/);
});

test('removeOfflineDraft, resetOfflineDraftCreation, adoptCreatedOfflineDraft, and local catalog stats resolve zombie backups', async () => {
	const draftRows = new Map();
	const snapshotRows = new Map();
	const legacyRows = new Map();
	const keyOf = id => Array.isArray(id) ? id.join(':') : `${id.user_id}:${id.article_id}`;
	const offlineDB = {
		writerDrafts: {
			get: async id => draftRows.get(keyOf(id)),
			add: async row => draftRows.set(keyOf(row), row),
			put: async row => draftRows.set(keyOf(row), row),
			delete: async id => draftRows.delete(keyOf(id)),
			update: async (id, patch) => draftRows.set(keyOf(id), { ...draftRows.get(keyOf(id)), ...patch })
		},
		writerSnapshots: {
			delete: async id => snapshotRows.delete(keyOf(id))
		},
		transaction: async (...args) => args.at(-1)()
	};
	const writerArticleDB = {
		articles: {
			where: () => ({
				equals: id => ({
					delete: async () => { legacyRows.delete(keyOf(id)); }
				})
			})
		}
	};
	const lib = library(
		'offlineWriter.js',
		[
			'createOfflineDraft', 'beginOfflineDraftCreation', 'saveOfflineDraft',
			'removeOfflineDraft', 'resetOfflineDraftCreation', 'adoptCreatedOfflineDraft',
			'mergeWriterCatalog'
		],
		{ offlineDB, writerArticleDB }
	);

	// 1. mergeWriterCatalog computes localTextCount & localUpdatedAt for offlineLocal backups.
	const created = await lib.createOfflineDraft(7, 18, '英杰宝藏简介', JSON.stringify([{ type: 'text', value: '测试正文123' }]), 10);
	const merged = lib.mergeWriterCatalog(
		[{ article_id: 10, article_type: 'spliter', article_chapter: 1, title: '第一卷' }],
		[{ ...created, conflict: true }]
	);
	assert.equal(merged[1].offlineLocal, true);
	assert.equal(merged[1].localTextCount, 7);
	assert.equal(merged[1].localUpdatedAt, created.updated_at);

	// 2. Concurrent edit during chapter creation migrates to remoteId and deletes negative ID instead of creating a zombie conflict.
	const payload = await lib.beginOfflineDraftCreation(created);
	await lib.saveOfflineDraft(7, { ...created, content: JSON.stringify([{ type: 'text', value: '建章期间新增内容' }]) });
	const clean = await lib.adoptCreatedOfflineDraft(created, 512, payload);
	assert.equal(clean, false);
	assert.equal(draftRows.has(`7:${created.article_id}`), false, 'negative-ID draft is removed');
	const migrated = draftRows.get('7:512');
	assert.ok(migrated, 'concurrent edits migrated onto remoteId');
	assert.equal(migrated.conflict, false);
	assert.equal(migrated.pending, true);

	// 3. Conflicted negative-ID draft can reset creation key & clear conflict, or be deleted outright with snapshots/legacy rows.
	const backup = await lib.createOfflineDraft(7, 18, '英杰宝藏简介（本地备份）', '[]', 10);
	const oldCreateKey = backup.create_key;
	await offlineDB.writerDrafts.update([7, backup.article_id], { conflict: true, create_payload: { title: 'stale' } });
	const reset = await lib.resetOfflineDraftCreation(7, backup.article_id);
	assert.equal(reset.conflict, false);
	assert.equal(reset.create_payload, null);
	assert.notEqual(reset.create_key, oldCreateKey);

	snapshotRows.set(`7:${backup.article_id}`, { article_id: backup.article_id });
	legacyRows.set(`7:${backup.article_id}`, { article_id: backup.article_id });
	assert.equal(await lib.removeOfflineDraft(7, backup.article_id, { novelId: 18, clearSnapshot: true, clearLegacy: true }), true);
	assert.equal(draftRows.has(`7:${backup.article_id}`), false);
	assert.equal(snapshotRows.has(`7:${backup.article_id}`), false);
	assert.equal(legacyRows.has(`7:${backup.article_id}`), false);
});

test('conflicted negative-ID backup can re-sync manually in editor, copyOfflineConflict suffixes title once, and adoptCloudDraftAfterConflict discards local draft', async () => {
	const { script, component } = loadChapterEditorDefinition();
	const methodsNode = component.properties.find(node => node.key.name === 'methods');
	const computedNode = component.properties.find(node => node.key.name === 'computed');
	const savedDrafts = new Map();
	const redirects = [];
	let firstAdd409 = true;
	let keyCounter = 0;

	const { writerBaseVersion, sameWriterContent, offlineDraftChoiceMatches } = library(
		'offlineWriter.js',
		['writerBaseVersion', 'sameWriterContent', 'offlineDraftChoiceMatches'],
		{ areLegacyContentsEquivalent: (a, b) => a === b }
	);

	const globals = {
		Date, Math, Number, String, Boolean, Array, Object, Promise, RegExp, Error,
		INPUT_SYNC_DELAY_MS: 350,
		OFFLINE_SYNC_RETRY_MS: 15000,
		OFFLINE_SYNC_UNAVAILABLE_RETRY_MS: 60000,
		OFFLINE_AUTO_SYNC_IDLE_MS: 2000,
		OFFLINE_FALLBACK_RECONNECT_ATTEMPTS: 3,
		SERVER_TIME_CACHE_TTL_MS: 60000,
		EDIT_LOCK_HEARTBEAT_MS: 30000,
		LOCK_RECONNECT_DELAYS_MS: [2000],
		DEFINITE_LOCK_CONFLICT_CODES: ['lock_taken'],
		STATUS_CAPSULE_DEFINITIONS: {},
		normalizeStatusCapsuleIds: ids => ids,
		setTimeout: () => 1,
		clearTimeout: () => {},
		setInterval: () => 1,
		clearInterval: () => {},
		uni: { redirectTo: opts => redirects.push(opts), showToast() {}, hideLoading() {} },
		window: {
			location: { href: 'https://app.invalid/#/pages/writers/chapterEditorNew?id=-88&local=1' },
			history: { state: null, replaceState(_s, _t, url) { globals.window.location.href = url; } }
		},
		document: { visibilityState: 'visible' },
		axios: {
			post: async (url, body) => {
				if (url.endsWith('/add_article')) {
					if (firstAdd409 && body.offline_create_key === 'deleted-key') {
						firstAdd409 = false;
						throw { response: { status: 409, data: { msg: 'offline draft destination changed' } } };
					}
					return { data: { insertId: 618 } };
				}
				return { data: { lock: { session_id: 's', user_id: 7 } } };
			},
			get: async () => ({ data: 'no data' })
		},
		isConnectivityError: () => false,
		isOffline: () => false,
		supportsOfflineSync: async () => true,
		localAccountId: () => 7,
		writerSessionMatches: uid => uid === 7,
		writerBaseVersion,
		sameWriterContent,
		offlineDraftChoiceMatches,
		normalizeLegacyContentForStorage: t => t,
		buildClientSyncTime: () => '20261217190000',
		getServerTime: async () => '20261217190000',
		getOfflineDraft: async (_u, id) => savedDrafts.get(Number(id)) || null,
		createOfflineDraft: async (userId, novelId, title, content, volumeId) => {
			const row = { user_id: userId, article_id: -99, novel_id: novelId, title, content, volume_id: volumeId, create_key: 'fresh-copy' };
			savedDrafts.set(-99, row);
			return row;
		},
		removeOfflineDraft: async (_u, id) => savedDrafts.delete(Number(id)),
		resetOfflineDraftCreation: async (_u, id) => {
			const cur = savedDrafts.get(Number(id));
			const updated = { ...cur, create_key: `new-key-${++keyCounter}`, create_payload: null, conflict: false, pending: true };
			savedDrafts.set(Number(id), updated);
			return updated;
		},
		beginOfflineDraftCreation: async draft => ({ title: draft.title, content: draft.content, volumeId: 0 }),
		adoptCreatedOfflineDraft: async draft => { savedDrafts.delete(Number(draft.article_id)); return true; },
		withOfflineDraftSyncLock: async (_u, id, fn) => { const cur = savedDrafts.get(Number(id)); if (cur) return fn(cur); },
		saveWriterSnapshot: async () => {},
		getWriterSnapshot: async () => null,
		notifyOfflineDraftsChanged: () => {},
		flagOfflineDraftConflict: async () => {},
		writerArticleDB: { articles: { add: async () => {} } },
		readWriterSyncState: () => null,
		clearWriterSyncState: () => {},
		isWriterSyncStatePending: () => false,
		markWriterSyncPending: () => ({}),
		markWriterSyncSynced: () => ({}),
		markWriterSyncInvalidated: () => ({})
	};

	const methods = vm.runInNewContext(`(${script.slice(methodsNode.value.start, methodsNode.value.end)})`, globals);
	const computed = vm.runInNewContext(`(${script.slice(computedNode.value.start, computedNode.value.end)})`, globals);
	const state = {
		$baseUrl: 'https://api.example.invalid',
		$offlineState: { status: 'online' },
		$t: key => (key === 'offline.backupTitleSuffix' ? '（本地备份）' : key),
		chapterId: -88,
		currentUserId: 7,
		editSessionId: 's',
		loadComplete: true,
		publishHandoffActive: false,
		leaveFinalized: false,
		isRealtimeCollaboration: false,
		localEditing: true,
		offlineSyncing: false,
		offlineConflict: true,
		offlineSaveState: 'offline.draftConflict',
		hasNewInput: false,
		contentVersion: 1,
		lastInputTime: new Date(0),
		article: { article_id: -88, novel_id: 2, novel_info: { novel_id: 2 }, title: '英杰宝藏简介', content: '["backup"]' },
		editorAccess: { access_role: 'owner', can_edit_draft: true, can_publish: true }
	};
	for (const [name, fn] of Object.entries(methods)) state[name] = fn.bind(state);
	Object.defineProperty(state, 'canShowOfflineSyncAction', { get: () => computed.canShowOfflineSyncAction.call(state) });
	state.getAuthToken = () => 'tk';
	state.shouldSuppressEditorSyncForCompletedPublish = () => false;
	state.startWritingTimer = () => {};
	state.updateSaveNotify = () => {};
	state.applyLegacyContentToEditor = content => { state.article.content = content; };
	state.resetWritingActivityCharacterTracking = () => {};

	// 1. Conflicted negative-ID chapter still shows Sync action and manual sync resets key & promotes to remoteId!
	assert.equal(state.canShowOfflineSyncAction, true);
	savedDrafts.set(-88, {
		user_id: 7, article_id: -88, novel_id: 2, create_key: 'deleted-key',
		title: '英杰宝藏简介', content: '["backup"]', conflict: true, pending: true, updated_at: 100
	});
	await state.syncOfflineDraft({ recheckConflict: true, manual: true });
	assert.equal(state.chapterId, 618);
	assert.equal(state.localEditing, false);
	assert.equal(state.offlineConflict, false);
	assert.equal(savedDrafts.has(-88), false);

	// 2. copyOfflineConflict appends backup suffix once without duplicating suffix.
	state.chapterId = 618;
	state.localEditing = true;
	state.offlineConflict = true;
	savedDrafts.set(618, { user_id: 7, article_id: 618, novel_id: 2, title: '英杰宝藏简介', content: '["v1"]', conflict: true });
	await state.copyOfflineConflict();
	assert.equal(savedDrafts.get(-99).title, '英杰宝藏简介（本地备份）');
	savedDrafts.set(618, { user_id: 7, article_id: 618, novel_id: 2, title: '英杰宝藏简介（本地备份）', content: '["v1"]', conflict: true });
	await state.copyOfflineConflict();
	assert.equal(savedDrafts.get(-99).title, '英杰宝藏简介（本地备份）');

	// 3. adoptCloudDraftAfterConflict discards conflicted local draft and loads cloud version cleanly.
	await state.adoptCloudDraftAfterConflict(
		{ article_id: 618, novel_id: 2, title: '英杰宝藏简介', content: '["cloud-latest"]', create_time: '20261217190000' },
		'v-cloud'
	);
	assert.equal(savedDrafts.has(618), false);
	assert.equal(state.localEditing, false);
	assert.equal(state.offlineConflict, false);
	assert.equal(state.article.content, '["cloud-latest"]');
});
