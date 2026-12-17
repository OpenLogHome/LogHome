const {
	calculateContentHash,
	repairArticleParagraphIds,
} = require('../bin/articleParagraphIds');
const { reconcileArticleCentos } = require('../bin/paragraphAnchorMatcher');

function parseArgs(argv) {
	const options = {
		fix: false,
		fixArticleIds: false,
		includeAllCentos: false,
		includeDeletedArticles: false,
		batchSize: 100,
		limit: 0,
		novelId: 0,
		articleId: 0,
		help: false,
	};

	for (const arg of argv) {
		if (arg === '--fix') {
			options.fix = true;
		} else if (arg === '--fix-article-ids') {
			options.fixArticleIds = true;
		} else if (arg === '--include-all-centos') {
			options.includeAllCentos = true;
		} else if (arg === '--include-deleted-articles') {
			options.includeDeletedArticles = true;
		} else if (arg.startsWith('--batch-size=')) {
			options.batchSize = Math.max(1, Number(arg.slice('--batch-size='.length)) || options.batchSize);
		} else if (arg.startsWith('--limit=')) {
			options.limit = Math.max(0, Number(arg.slice('--limit='.length)) || 0);
		} else if (arg.startsWith('--novel-id=')) {
			options.novelId = Math.max(0, Number(arg.slice('--novel-id='.length)) || 0);
		} else if (arg.startsWith('--article-id=')) {
			options.articleId = Math.max(0, Number(arg.slice('--article-id='.length)) || 0);
		} else if (arg === '--help' || arg === '-h') {
			options.help = true;
		}
	}

	return options;
}

function printHelp(logger = console) {
	logger.log(`
Usage:
  node scripts/reanchor_paragraph_comments.js [options]

Options:
  --fix                       Write repaired article_cento.paragraph_id updates to MySQL (default: dry-run).
  --fix-article-ids           Also deduplicate damaged duplicate paragraph IDs in articles.content before matching.
  --novel-id=ID               Only scan chapters belonging to a specific novel_id.
  --article-id=ID             Only scan a single article_id.
  --include-all-centos        Also scan unreferenced deleted highlights (default scans active highlights + all non-deleted comments).
  --include-deleted-articles  Include deleted articles (default only scans articles.deleted = 0).
  --batch-size=N              Articles per batch (default: 100).
  --limit=N                   Stop after scanning N articles (default: unlimited).
`);
}

async function runReanchorMigration(options = {}, deps = {}) {
	const queryFn = deps.query || require('../sql').query;
	const logger = deps.logger || console;

	const summary = {
		articlesScanned: 0,
		articlesRepairedIds: 0,
		centosScanned: 0,
		kept: 0,
		keptUnanchored: 0,
		relocated: 0,
		unanchored: 0,
		updated: 0,
		failed: 0,
	};

	let lastArticleId = 0;
	const batchSize = Math.max(1, Number(options.batchSize) || 100);
	const limit = Math.max(0, Number(options.limit) || 0);

	logger.log(options.fix ? 'mode: fix' : 'mode: dry-run');

	while (true) {
		const where = [
			'a.article_id > ?',
			'a.content IS NOT NULL',
			"COALESCE(a.article_type, 'richtext') NOT IN ('spliter', 'mangaStrip', 'mangaPage')",
		];
		const params = [lastArticleId];

		if (!options.includeDeletedArticles) {
			where.push('a.deleted = 0');
		}
		if (options.novelId) {
			where.push('a.novel_id = ?');
			params.push(Number(options.novelId));
		}
		if (options.articleId) {
			where.push('a.article_id = ?');
			params.push(Number(options.articleId));
		}

		const centoScopeSql = options.includeAllCentos
			? 'EXISTS (SELECT 1 FROM article_cento c WHERE c.article_id = a.article_id)'
			: `EXISTS (
				SELECT 1 FROM article_cento c
				LEFT JOIN novel_comments nc ON nc.cento_id = c.article_cento_id AND nc.deleted = 0
				WHERE c.article_id = a.article_id
				  AND (c.is_delete = 0 OR nc.essay_comment_id IS NOT NULL)
			)`;
		where.push(centoScopeSql);

		const remaining = limit ? Math.max(1, Math.min(batchSize, limit - summary.articlesScanned)) : batchSize;
		params.push(remaining);

		const articles = await queryFn(
			`SELECT a.article_id, a.novel_id, a.title, a.article_type, a.content
			 FROM articles a
			 WHERE ${where.join(' AND ')}
			 ORDER BY a.article_id ASC
			 LIMIT ?`,
			params,
		);

		if (!articles || articles.length === 0) {
			break;
		}

		const batchArticleIds = articles.map((item) => Number(item.article_id));
		const batchCentos = await queryFn(
			options.includeAllCentos
				? `SELECT c.article_cento_id, c.article_id, c.paragraph_id, c.paragraph, c.is_delete
				   FROM article_cento c
				   WHERE c.article_id IN (?)
				   ORDER BY c.article_id ASC, c.article_cento_id ASC`
				: `SELECT DISTINCT c.article_cento_id, c.article_id, c.paragraph_id, c.paragraph, c.is_delete
				   FROM article_cento c
				   LEFT JOIN novel_comments nc ON nc.cento_id = c.article_cento_id AND nc.deleted = 0
				   WHERE c.article_id IN (?)
				     AND (c.is_delete = 0 OR nc.essay_comment_id IS NOT NULL)
				   ORDER BY c.article_id ASC, c.article_cento_id ASC`,
			[batchArticleIds],
		);
		const centosByArticleId = new Map();
		for (const cento of Array.isArray(batchCentos) ? batchCentos : []) {
			const aid = Number(cento.article_id ?? batchArticleIds[0]);
			if (!centosByArticleId.has(aid)) centosByArticleId.set(aid, []);
			centosByArticleId.get(aid).push(cento);
		}

		for (const article of articles) {
			lastArticleId = Number(article.article_id);
			summary.articlesScanned += 1;

			let workingContent = article.content;
			if (options.fixArticleIds && article.article_type !== 'worldVocabulary') {
				const repaired = repairArticleParagraphIds(workingContent, { fillMissing: false });
				if (repaired.hasDuplicateIds && repaired.changed) {
					workingContent = repaired.content;
					logger.log(
						`${options.fix ? 'fixing' : 'would fix'} duplicate paragraph IDs in article_id=${article.article_id} "${article.title || ''}"`,
					);
					if (options.fix) {
						try {
							await queryFn(
								'UPDATE articles SET content = ?, content_hash = ? WHERE article_id = ?',
								[workingContent, calculateContentHash(workingContent), article.article_id],
							);
							summary.articlesRepairedIds += 1;
						} catch (error) {
							summary.failed += 1;
							logger.error(`failed updating article_id=${article.article_id}:`, error.message || error);
							continue;
						}
					} else {
						summary.articlesRepairedIds += 1;
					}
				}
			}

			const centos = centosByArticleId.get(Number(article.article_id)) || [];

			const { updates, stats } = reconcileArticleCentos(
				centos,
				workingContent,
				article.article_type || 'richtext',
			);

			summary.centosScanned += stats.total;
			summary.kept += stats.kept;
			summary.keptUnanchored += stats.keptUnanchored;
			summary.relocated += stats.relocated;
			summary.unanchored += stats.unanchored;

			if (updates.length > 0) {
				const preview = updates
					.slice(0, 8)
					.map((u) => `#${u.articleCentoId}:${u.oldParagraphId}->${u.newParagraphId}(${u.action},sim=${u.similarity})`)
					.join(', ');
				const more = updates.length > 8 ? ` ... (+${updates.length - 8} more)` : '';
				logger.log(
					`${options.fix ? 'updating' : 'would update'} article_id=${article.article_id} (novel_id=${article.novel_id}) "${article.title || ''}": ${preview}${more}`,
				);
			}

			if (options.fix && updates.length > 0) {
				for (const item of updates) {
					try {
						await queryFn(
							'UPDATE article_cento SET paragraph_id = ? WHERE article_cento_id = ?',
							[item.newParagraphId, item.articleCentoId],
						);
						summary.updated += 1;
					} catch (error) {
						summary.failed += 1;
						logger.error(`failed updating article_cento_id=${item.articleCentoId}:`, error.message || error);
					}
				}
			}

			if (options.articleId || (limit && summary.articlesScanned >= limit)) {
				break;
			}
		}

		if (options.articleId || (limit && summary.articlesScanned >= limit)) {
			break;
		}
	}

	logger.log(
		`summary: articlesScanned=${summary.articlesScanned}, centosScanned=${summary.centosScanned}, ` +
		`kept=${summary.kept}, relocated=${summary.relocated}, unanchored=${summary.unanchored}, ` +
		`keptUnanchored=${summary.keptUnanchored}, updated=${summary.updated}, failed=${summary.failed}`,
	);
	if (!options.fix) {
		logger.log('dry-run only; rerun with --fix to persist paragraph_id updates.');
	}

	return summary;
}

if (require.main === module) {
	const options = parseArgs(process.argv.slice(2));
	if (options.help) {
		printHelp();
		process.exit(0);
	}
	runReanchorMigration(options)
		.then(() => process.exit(0))
		.catch((error) => {
			console.error(error);
			process.exit(1);
		});
}

module.exports = {
	parseArgs,
	runReanchorMigration,
};
