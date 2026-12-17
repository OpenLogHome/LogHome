const crypto = require('crypto');

function calculateContentHash(content) {
	if (!content) return '';
	return crypto.createHash('md5').update(content).digest('hex');
}

function parsePositiveParagraphId(rawId) {
	if (rawId === null || rawId === undefined || rawId === '') {
		return null;
	}

	const normalizedId = Number(rawId);
	return Number.isInteger(normalizedId) && normalizedId > 0
		? normalizedId
		: null;
}

function parseArticleContent(content) {
	if (typeof content !== 'string' || !content) {
		return null;
	}

	try {
		const blocks = JSON.parse(content);
		return Array.isArray(blocks) ? blocks : null;
	} catch (error) {
		return null;
	}
}

function getTextBlocks(blocks) {
	return blocks.filter((block) => (
		block &&
		typeof block === 'object' &&
		!Array.isArray(block) &&
		block.type === 'text'
	));
}

function getEffectiveParagraphId(block) {
	return parsePositiveParagraphId(block.id) ||
		parsePositiveParagraphId(block.paragraph_id);
}

function inspectArticleParagraphIds(content) {
	const blocks = parseArticleContent(content);
	if (!blocks) {
		return {
			parseable: false,
			textBlockCount: 0,
			duplicateIds: [],
			duplicateCount: 0,
			hasDuplicateIds: false,
		};
	}

	const idCounts = new Map();
	const textBlocks = getTextBlocks(blocks);
	for (const block of textBlocks) {
		const paragraphId = getEffectiveParagraphId(block);
		if (!paragraphId) {
			continue;
		}
		idCounts.set(paragraphId, (idCounts.get(paragraphId) || 0) + 1);
	}

	const duplicateIds = Array.from(idCounts.entries())
		.filter((entry) => entry[1] > 1)
		.map((entry) => ({
			id: entry[0],
			count: entry[1],
		}));

	return {
		parseable: true,
		textBlockCount: textBlocks.length,
		duplicateIds,
		duplicateCount: duplicateIds.reduce((sum, item) => sum + item.count - 1, 0),
		hasDuplicateIds: duplicateIds.length > 0,
	};
}

function hasMeaningfulParagraphText(value) {
	const raw = Array.isArray(value) ? value.join('') : String(value == null ? '' : value);
	return raw.replace(/[\s\u3000]+/g, '').length > 0;
}

function repairArticleParagraphIds(content, options = {}) {
	const blocks = parseArticleContent(content);
	if (!blocks) {
		return {
			content,
			changed: false,
			...inspectArticleParagraphIds(content),
		};
	}

	const shouldFillMissing = options.fillMissing !== false;
	const inspection = inspectArticleParagraphIds(content);
	let maxId = Math.max(0, Number(options.minMaxId) || 0);
	const winnerById = new Map();

	blocks.forEach((block, index) => {
		if (!block || typeof block !== 'object' || Array.isArray(block) || block.type !== 'text') {
			return;
		}
		const paragraphId = getEffectiveParagraphId(block);
		if (!paragraphId) {
			return;
		}
		if (paragraphId > maxId) {
			maxId = paragraphId;
		}
		const nonEmpty = hasMeaningfulParagraphText(block.value);
		const existing = winnerById.get(paragraphId);
		if (!existing || (!existing.nonEmpty && nonEmpty)) {
			winnerById.set(paragraphId, { index, nonEmpty });
		}
	});

	let mutated = false;
	const normalizedBlocks = blocks.map((block, index) => {
		if (!block || typeof block !== 'object' || Array.isArray(block) || block.type !== 'text') {
			return block;
		}

		const effectiveId = getEffectiveParagraphId(block);
		if (effectiveId) {
			const winner = winnerById.get(effectiveId);
			if (winner && winner.index === index) {
				if (parsePositiveParagraphId(block.id) === effectiveId && block.id === effectiveId) {
					return block;
				}
				mutated = true;
				return {
					...block,
					id: effectiveId,
				};
			}
			// Duplicate block (e.g. from paragraph split or copy-paste): allocate a new ID without shifting other paragraphs.
			maxId += 1;
			mutated = true;
			return {
				...block,
				id: maxId,
			};
		}

		if (!shouldFillMissing) {
			return block;
		}

		maxId += 1;
		mutated = true;
		return {
			...block,
			id: maxId,
		};
	});

	return {
		content: mutated ? JSON.stringify(normalizedBlocks) : content,
		changed: mutated,
		...inspection,
	};
}

function ensureArticleParagraphIds(content) {
	return repairArticleParagraphIds(content).content;
}

module.exports = {
	calculateContentHash,
	ensureArticleParagraphIds,
	getEffectiveParagraphId,
	inspectArticleParagraphIds,
	parsePositiveParagraphId,
	repairArticleParagraphIds,
};
