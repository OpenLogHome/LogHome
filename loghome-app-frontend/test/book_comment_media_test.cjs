const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const compiler = require('vue/compiler-sfc');
const source = fs.readFileSync(path.resolve(__dirname, '../pages/readers/bookComment.vue'), 'utf8');
const amountsSource = fs.readFileSync(path.resolve(__dirname, '../common/chapter-comment-api.js'), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
function setup(axios = {}) {
	const module = { exports: {} };
	const chapterApi = { exports: {} };
	vm.runInNewContext(amountsSource.replace(/^import .*;\s*$/gm, '').replace('export async function', 'module.exports = async function'), {
		module: chapterApi, axios,
	});
	const parsed = compiler.parse({ source, filename: 'bookComment.vue' });
	vm.runInNewContext(parsed.script.content.replace(/^\s*import .*;?\s*$/gm, '').replace(/export\s+default/, 'module.exports ='), {
		module, axios, nothing: {}, commentItem: {}, emojiPicker: {}, darkModeMixin: {}, console, setTimeout, clearTimeout,
		MangaIcon: {}, fetchArticleCommentAmounts: chapterApi.exports,
		uni: { showLoading() {}, hideLoading() {}, showToast() {} },
		window: { localStorage: { getItem: () => JSON.stringify({ tk: 'token-a', id: 34 }) } },
	});
	const context = { ...module.exports.data(), ...module.exports.methods, $baseUrl: '', $emit() {}, $t: key => key, utc2beijing: value => value, fetchPraiseStatusMap: async () => ({}) };
	return context;
}
const root = { essay_comment_id: 19671, name: '作者', media_urls: '[]', replies: [] };
test('empty serialized media, null and malformed fields never produce images', () => {
	const context = setup();
	for (const value of ['[]', null, undefined, '', 'null', '{}', 'invalid', [null, '', 12]]) {
		assert.deepEqual(plain(context.buildCommentItem({ ...root, media_urls: value }).media_urls), []);
	}
});
test('actual attachments survive array and JSON representations on comments and replies', () => {
	const context = setup();
	const images = ['https://example.com/a.png', 'https://example.com/b.gif'];
	for (const value of [images, JSON.stringify(images)]) {
		const result = context.buildCommentItem({ ...root, media_urls: value, replies: [{ essay_comment_id: 2, media_urls: value }] });
		assert.deepEqual(plain(result.media_urls), images);
		assert.deepEqual(plain(result.reviewLess[0].media_urls), images);
	}
});
test('message deep link preloads an older image-free comment without phantom thumbnails', async () => {
	let inserted;
	const context = setup({ get: async url => ({ data: url.includes('novel_comment_from_comment_id') ? [plain(root)] : [{ essay_comment_id: 2, media_urls: '[]' }] }) });
	context.$refs = { paging: { addDataFromTop: rows => { inserted = rows; } } };
	await context.loadComment(19671);
	assert.equal(inserted[0].comment_id, 19671);
	assert.deepEqual(plain(inserted[0].media_urls), []);
	assert.deepEqual(plain(inserted[0].reviewLess[0].media_urls), []);
});
test('single-comment backend endpoint returns parsed attachment arrays', async () => {
	const backend = fs.readFileSync(path.resolve(__dirname, '../../loghome-backend/routes/community.js'), 'utf8');
	const helpers = backend.slice(backend.indexOf('function parseCommentMediaUrls('), backend.indexOf('function isMangaWork('));
	const route = backend.slice(backend.indexOf("router.get('/novel_comment_from_comment_id'"), backend.indexOf("router.get('/novel_commonts_amount'"));
	let handler, result;
	const rows = [{ media_urls: '[]' }, { media_urls: '["https://example.com/a.png"]' }, { media_urls: null }];
	vm.runInNewContext(helpers + route, {
		router: { get: (_, fn) => { handler = fn; } }, query: async () => rows,
		avatarFrames: { decorateRows: async () => {} }, console,
	});
	await handler({ query: { comment_id: 19671 } }, { end: value => { result = JSON.parse(value); } });
	assert.deepEqual(result.map(item => item.media_urls), [[], ['https://example.com/a.png'], []]);
});
test('book comment template compiles with stable comment keys', () => {
	const parsed = compiler.parse({ source, filename: 'bookComment.vue' });
	assert.deepEqual(compiler.compileTemplate({ source: parsed.template.content, filename: 'bookComment.vue' }).errors, []);
	assert(source.includes(':key="item.comment_id"'));
	assert(source.includes('<manga-icon name="chevronDown"'));
	assert(source.includes('<manga-icon name="check"'));
});

test('one request loads the root-comment counts for the whole chapter picker, including zero for absent chapters', async () => {
	const requests = [];
	const context = setup({
		get: async (url, options) => {
			requests.push([url, plain(options.params)]);
			return { data: [{ article_id: 42, amount: '12' }, { article_id: 43, amount: 1 }] };
		},
	});
	context.novelId = 7;
	context.$tc = (_key, count) => count;
	await context.fetchChapterCommentAmounts();
	assert.deepEqual(requests, [['/community/novel_articles_comment_amounts', { id: 7 }]]);
	assert.deepEqual([42, 43, 44].map(id => context.chapterCommentCount(id)), [12, 1, 0]);
});

test('a newer counts result wins, and an unavailable count never becomes zero', async () => {
	const requests = [];
	const context = setup({ get: () => new Promise(resolve => requests.push(resolve)) });
	context.novelId = 7;
	const first = context.fetchChapterCommentAmounts();
	const second = context.fetchChapterCommentAmounts();
	requests[1]({ data: { msg: 'error' } });
	await second;
	assert.equal(context.chapterCommentAmounts, null);
	requests[0]({ data: [{ article_id: 42, amount: 4 }] });
	await first;
	assert.equal(context.chapterCommentAmounts, null);
	const retry = context.fetchChapterCommentAmounts();
	requests[2]({ data: [] });
	await retry;
	assert.deepEqual(plain(context.chapterCommentAmounts), {});
});

test('submitting a paragraph comment immediately preserves cento quote, chapter title and zero likeNum', async () => {
	let inserted;
	const context = setup({
		post: async (_url, body) => ({
			data: {
				essay_comment_id: 20800,
				author_id: 75,
				user_id: 34,
				name: '测试读者',
				avatar_url: 'https://example.com/avatar.png',
				comment_time: '2026-12-08T09:00:00.000Z',
				content: body.content,
				article_id: body.article_id,
				article_title: '第46章.焚火战士卓希娅',
				cento_id: 9500,
				cento: {
					article_cento_id: 9500,
					article_id: body.article_id,
					paragraph_id: body.paragraph_id,
					paragraph: '段落引文内容',
					user_id: 34,
				},
			},
		}),
	});
	context.$refs = { paging: { addDataFromTop: rows => { inserted = rows; } } };
	context.novelId = 168;
	context.articleId = 9168;
	context.paragraphId = 99;
	context.paragraph = '段落引文内容';
	context.commentText = '新段落评论';
	await context.submitComment();
	assert.equal(inserted.length, 1);
	assert.equal(inserted[0].likeNum, 0);
	assert.equal(inserted[0].article_title, '第46章.焚火战士卓希娅');
	assert.deepEqual(plain(inserted[0].cento), {
		article_cento_id: 9500,
		article_id: 9168,
		paragraph_id: 99,
		paragraph: '段落引文内容',
		user_id: 34,
	});
});

test('mobile writer legacy adapter repairs duplicate split IDs without shifting later paragraphs', () => {
	const adapterSource = fs.readFileSync(path.resolve(__dirname, '../lib/writerEditorLegacyAdapter.js'), 'utf8');
	const adapterMod = { exports: {} };
	vm.runInNewContext(
		adapterSource.replace(/export function /g, 'function ') +
		'\nmodule.exports = { normalizeLegacyContentForStorage, docToLegacyBlocks };',
		{ module: adapterMod, console },
	);
	const repaired = JSON.parse(adapterMod.exports.normalizeLegacyContentForStorage(JSON.stringify([
		{ type: 'text', id: 10, value: '第一段' },
		{ type: 'text', id: 20, value: '　　' },
		{ type: 'text', id: 20, value: '　　第二段正文' },
		{ type: 'text', id: 30, value: '第三段正文' },
	])));
	assert.deepEqual(repaired.map(item => item.id), [10, 31, 20, 30]);
});

test('comment item displays modified badge and navigates with paragraphLost when paragraph_id <= 0', () => {
	const itemSource = fs.readFileSync(path.resolve(__dirname, '../components/dl-review/item.vue'), 'utf8');
	const parsed = compiler.parse({ source: itemSource, filename: 'item.vue' });
	assert.deepEqual(compiler.compileTemplate({ source: parsed.template.content, filename: 'item.vue' }).errors, []);
	assert(parsed.template.content.includes("reader.book.paragraphModified"));

	const itemMod = { exports: {} };
	let navigatedUrl = '';
	vm.runInNewContext(parsed.script.content.replace(/^\s*import .*;?\s*$/gm, '').replace(/export\s+default/, 'module.exports ='), {
		module: itemMod, dnIcon: {}, PixelThumb: {}, followBtn: {}, axios: {}, darkModeMixin: {},
		window: { localStorage: { getItem: () => 'page' } },
		uni: { navigateTo: ({ url }) => { navigatedUrl = url; } },
		console, setTimeout,
	});
	itemMod.exports.methods.navToChapter.call({
		reviewMsg: { article_id: 9168, cento: { paragraph_id: -1, paragraph: '旧快照' } },
	});
	assert.equal(navigatedUrl, '/pages/readers/newReader/article?id=9168&paragraphLost=1');

	itemMod.exports.methods.navToChapter.call({
		reviewMsg: { article_id: 9168, cento: { paragraph_id: 60, paragraph: '有效段落' } },
	});
	assert.equal(navigatedUrl, '/pages/readers/newReader/article?id=9168&paragraphId=60');
});
