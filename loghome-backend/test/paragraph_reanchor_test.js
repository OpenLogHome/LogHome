const assert = require('node:assert/strict');
const { repairArticleParagraphIds } = require('../bin/articleParagraphIds');
const {
	computeParagraphSimilarity,
	reanchorArticleParagraphIds,
	reconcileArticleCentos,
} = require('../bin/paragraphAnchorMatcher');
const { parseArgs, runReanchorMigration } = require('../scripts/reanchor_paragraph_comments');

async function main() {
	// 1. P0-A: Duplicate ID repair never renumbers the whole chapter 1..N
	const splitMiddle = JSON.stringify([
		{ type: 'text', id: 10, value: '　　第一段保持不变。' },
		{ type: 'text', id: 20, value: '　　第二段前半部分。' },
		{ type: 'text', id: 20, value: '　　第二段拆分出的后半部分。' },
		{ type: 'text', id: 30, value: '　　第三段绝对不能被顺延成4！' },
	]);
	const fixedMiddle = JSON.parse(repairArticleParagraphIds(splitMiddle).content);
	assert.deepEqual(fixedMiddle.map((b) => b.id), [10, 20, 31, 30]);

	// Pressing Enter at the very start of an indented paragraph puts "" first and the real text second.
	const splitLeadingBlank = JSON.stringify([
		{ type: 'text', id: 20, value: '　　' },
		{ type: 'text', id: 20, value: '　　真正的第二段正文。' },
		{ type: 'text', id: 30, value: '　　第三段正文。' },
	]);
	const fixedLeading = JSON.parse(repairArticleParagraphIds(splitLeadingBlank).content);
	assert.deepEqual(fixedLeading.map((b) => b.id), [31, 20, 30]);
	console.log('PASS duplicate paragraph ID repair preserves non-empty anchors without full-chapter renumbering');

	// 2. P0-B: Publish-time similarity re-anchoring handles external full-text paste, typo edits, and retired deleted IDs
	const previousPublished = JSON.stringify([
		{ type: 'text', id: 10, value: '　　夜色笼罩着常静东的废墟。' },
		{ type: 'text', id: 60, value: '　　在所有水流的汇合下，已经没有人能阻止“狂浪”的诞生了。' },
		{ type: 'text', id: 90, value: '　　那套岩石铠甲彻底崩坏，「断渊」的水刃又将脚下的土地也给斩出一道深痕。' },
		{ type: 'text', id: 99, value: '　　这一段后来被作者彻底删除了，下面有读者评论。' },
	]);
	const activeCentos = [
		{ article_cento_id: 9323, paragraph_id: 60, paragraph: '　　在所有水流的汇合下，已经没有人能阻止“狂浪”的诞生了。', is_delete: 2 },
		{ article_cento_id: 9321, paragraph_id: 90, paragraph: '　　那套岩石铠甲彻底崩坏，「断渊」的水刃又将脚下的土地也给斩出一道深痕。', is_delete: 0 },
		{ article_cento_id: 9324, paragraph_id: 99, paragraph: '　　这一段后来被作者彻底删除了，下面有读者评论。', is_delete: 2 },
	];

	// Simulate author pasting back from external editor (sequential 1..5 IDs, inserted intro paragraph, edited para 60, deleted para 99, added new ending)
	const pastedFromExternal = JSON.stringify([
		{ type: 'text', id: 1, value: '　　【作者新加的开场过渡段】风雪骤停。' },
		{ type: 'text', id: 2, value: '　　夜色笼罩着常静东的废墟。' },
		{ type: 'text', id: 3, value: '　　在所有水流的汇合之下，再也没有人能阻止「狂浪」的诞生了！' },
		{ type: 'text', id: 4, value: '　　那套岩石铠甲彻底崩坏，「断渊」的水刃又将脚下的土地也给斩出一道深痕。' },
		{ type: 'text', id: 5, value: '　　【全新结尾段落】远处的号角声再次吹响，铁骑踏破晨雾。' },
	]);

	const reanchored = reanchorArticleParagraphIds(pastedFromExternal, {
		previousContent: previousPublished,
		activeCentos,
	});
	const reanchoredBlocks = JSON.parse(reanchored.content);
	assert.equal(reanchoredBlocks[1].id, 10); // exact match restored
	assert.equal(reanchoredBlocks[2].id, 60); // fuzzy + quote-style edited paragraph restored
	assert.equal(reanchoredBlocks[3].id, 90); // exact match restored
	assert.ok(reanchoredBlocks[0].id > 99, 'newly inserted opening paragraph must receive fresh ID > 99');
	assert.ok(reanchoredBlocks[4].id > 99, 'newly added ending paragraph must not hijack deleted ID 99');
	assert.ok(!reanchoredBlocks.some((b) => b.id === 99), 'deleted commented paragraph ID 99 must be retired');
	console.log('PASS publish-time re-anchoring preserves exact & edited anchors across full-text paste and retires deleted IDs');

	// Reconciling centos after publish marks deleted para 99 as -1 while keeping 60 and 90
	const postPublishSync = reconcileArticleCentos(activeCentos, reanchored.content);
	assert.deepEqual(postPublishSync.updates, [
		{ articleCentoId: 9324, action: 'unanchor', oldParagraphId: 99, newParagraphId: -1, similarity: 0 },
	]);
	assert.equal(postPublishSync.stats.kept, 2);
	assert.equal(postPublishSync.stats.unanchored, 1);

	// 3. P1: Historical batch migration dry-run vs fix
	const driftedChapterContent = JSON.stringify([
		{ type: 'text', id: 1, value: '　　新加的序言第一段。' },
		{ type: 'text', id: 2, value: '　　“是。”' },
		{ type: 'text', id: 3, value: '　　中间隔开的一段描写，篝火熊熊燃烧。' },
		{ type: 'text', id: 4, value: '　　在所有水流的汇合下，已经没有人能阻止「狂浪」的诞生了。卓希娅握紧了战斧。' },
		{ type: 'text', id: 50, value: '　　“是。”' },
	]);
	const driftedCentos = [
		// Shifted from id=2 to id=4 and merged with another sentence
		{ article_cento_id: 501, paragraph_id: 2, paragraph: '　　在所有水流的汇合下，已经没有人能阻止「狂浪」的诞生了。', is_delete: 2 },
		// Duplicate short dialogue near id=48 -> should pick id=50 (closest to 48), not id=2!
		{ article_cento_id: 502, paragraph_id: 48, paragraph: '　　“是。”', is_delete: 0 },
		// Completely deleted paragraph (old id=3 now holds unrelated campfire text)
		{ article_cento_id: 503, paragraph_id: 3, paragraph: '　　这段关于飞空艇引擎的说明已经被作者彻底删掉了。', is_delete: 2 },
	];

	const dbWrites = [];
	const mockQuery = async (sql, params) => {
		if (sql.includes('FROM articles a')) {
			return params[0] === 0
				? [{ article_id: 9168, novel_id: 168, title: '测试章节', article_type: 'richtext', content: driftedChapterContent }]
				: [];
		}
		if (sql.includes('FROM article_cento c')) {
			return driftedCentos;
		}
		if (sql.startsWith('UPDATE article_cento SET paragraph_id')) {
			dbWrites.push(params);
			return { affectedRows: 1 };
		}
		throw new Error('Unexpected SQL: ' + sql);
	};
	const silentLogger = { log() {}, error() {} };

	const drySummary = await runReanchorMigration(parseArgs(['--novel-id=168']), {
		query: mockQuery,
		logger: silentLogger,
	});
	assert.equal(drySummary.relocated, 2);
	assert.equal(drySummary.unanchored, 1);
	assert.equal(drySummary.updated, 0);
	assert.equal(dbWrites.length, 0);

	const fixSummary = await runReanchorMigration(parseArgs(['--novel-id=168', '--fix']), {
		query: mockQuery,
		logger: silentLogger,
	});
	assert.equal(fixSummary.updated, 3);
	assert.deepEqual(dbWrites, [
		[4, 501],   // relocated merged sentence to id=4
		[50, 502],  // short dialogue matched to closest occurrence id=50
		[-1, 503],  // deleted paragraph marked unanchored -1
	]);
	assert.equal(computeParagraphSimilarity('“是。”', '“嗯。”'), 0, 'short distinct dialogue lines never fuzzy-collide');
	console.log('PASS historical migration dry-run and --fix relocate shifted/merged paragraphs, disambiguate short lines by proximity, and unanchor deleted paragraphs');
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
