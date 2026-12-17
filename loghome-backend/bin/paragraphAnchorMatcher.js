const {
	ensureArticleParagraphIds,
	getEffectiveParagraphId,
	parsePositiveParagraphId,
	repairArticleParagraphIds,
} = require('./articleParagraphIds');
const { readerParagraphs } = require('./readerParagraphs');

const PUNCTUATION_AND_SPACE_RE = /[\s\u3000，。！？；：、“”‘’「」『』（）()[\]【】《》〈〉—…·,.!?;:'"\-_~`]+/g;

function extractBlockText(value) {
	return Array.isArray(value) ? value.join('') : String(value == null ? '' : value);
}

function normalizeParagraphText(text) {
	return extractBlockText(text)
		.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '')
		.replace(/[\s\u3000]+/g, ' ');
}

function normalizeCoreText(text) {
	return extractBlockText(text).replace(PUNCTUATION_AND_SPACE_RE, '');
}

function buildBigramCounts(str) {
	const counts = new Map();
	if (str.length < 2) {
		if (str.length === 1) counts.set(str, 1);
		return { counts, total: str.length };
	}
	for (let i = 0; i < str.length - 1; i += 1) {
		const gram = str.slice(i, i + 2);
		counts.set(gram, (counts.get(gram) || 0) + 1);
	}
	return { counts, total: str.length - 1 };
}

function diceSimilarity(left, right) {
	if (!left || !right) return 0;
	if (left === right) return 1;
	const a = buildBigramCounts(left);
	const b = buildBigramCounts(right);
	if (a.total === 0 || b.total === 0) return 0;
	let overlap = 0;
	for (const [gram, countA] of a.counts.entries()) {
		const countB = b.counts.get(gram) || 0;
		if (countB > 0) overlap += Math.min(countA, countB);
	}
	return (2 * overlap) / (a.total + b.total);
}

function longestCommonSubstringLength(left, right) {
	if (!left || !right) return 0;
	const prev = new Uint16Array(right.length + 1);
	let maxLen = 0;
	for (let i = 1; i <= left.length; i += 1) {
		const leftCode = left.charCodeAt(i - 1);
		for (let j = right.length; j >= 1; j -= 1) {
			if (leftCode === right.charCodeAt(j - 1)) {
				const len = prev[j - 1] + 1;
				prev[j] = len;
				if (len > maxLen) maxLen = len;
			} else {
				prev[j] = 0;
			}
		}
	}
	return maxLen;
}

function computeParagraphSimilarity(textA, textB) {
	const normA = normalizeParagraphText(textA);
	const normB = normalizeParagraphText(textB);
	if (!normA || !normB) return 0;
	if (normA === normB) return 1;

	const coreA = normalizeCoreText(normA);
	const coreB = normalizeCoreText(normB);
	if (coreA.length > 0 && coreA === coreB) return 0.98;

	// Very short dialogue lines (e.g. "是。" / "嗯？") must match exact words to avoid accidental fuzzy collisions.
	if (Math.max(coreA.length, coreB.length) < 6) {
		return 0;
	}

	let score = diceSimilarity(coreA, coreB);
	const shorter = coreA.length <= coreB.length ? coreA : coreB;
	const longer = coreA.length <= coreB.length ? coreB : coreA;
	if (shorter.length >= 8 && longer.includes(shorter)) {
		const containmentScore = 0.74 + 0.22 * (shorter.length / longer.length);
		score = Math.max(score, Math.min(0.96, containmentScore));
	}

	// Sharing >= 10 consecutive non-punctuation characters strongly identifies a partially rewritten/split paragraph.
	const lcsRun = longestCommonSubstringLength(shorter, longer);
	if (lcsRun >= 10) {
		const runScore = Math.min(0.92, 0.58 + (lcsRun - 10) * 0.012);
		score = Math.max(score, runScore);
	}

	return score;
}

function parseJsonBlocks(rawContent) {
	if (Array.isArray(rawContent)) {
		return rawContent.map((item) => (item && typeof item === 'object' ? { ...item } : item));
	}
	if (typeof rawContent !== 'string' || !rawContent) return null;
	try {
		const parsed = JSON.parse(rawContent);
		return Array.isArray(parsed)
			? parsed.map((item) => (item && typeof item === 'object' ? { ...item } : item))
			: null;
	} catch (_) {
		return null;
	}
}

function isTextBlock(block) {
	return Boolean(block) && typeof block === 'object' && !Array.isArray(block) && (!block.type || block.type === 'text');
}

function maxSimilarityAgainstAnchor(anchor, text) {
	let best = anchor.text ? computeParagraphSimilarity(anchor.text, text) : 0;
	for (const centoText of anchor.centoTexts) {
		const sim = computeParagraphSimilarity(centoText, text);
		if (sim > best) best = sim;
	}
	return best;
}

function maxSimilarityAgainstCentos(anchor, text) {
	let best = 0;
	for (const centoText of anchor.centoTexts) {
		const sim = computeParagraphSimilarity(centoText, text);
		if (sim > best) best = sim;
	}
	return best;
}

function reanchorArticleParagraphIds(newContent, options = {}) {
	const parsedNew = parseJsonBlocks(newContent);
	if (!parsedNew) {
		const fallback = ensureArticleParagraphIds(newContent);
		return {
			content: fallback,
			changed: fallback !== newContent,
		};
	}

	const activeCentos = Array.isArray(options.activeCentos) ? options.activeCentos : [];
	const prevParagraphs = options.previousContent
		? readerParagraphs(options.previousContent, options.articleType || 'richtext').filter((item) => item && item.type === 'text')
		: [];

	let maxHistoricalId = 0;
	for (const item of prevParagraphs) {
		const id = parsePositiveParagraphId(item.id);
		if (id && id > maxHistoricalId) maxHistoricalId = id;
	}
	for (const cento of activeCentos) {
		const id = parsePositiveParagraphId(cento && cento.paragraph_id);
		if (id && id > maxHistoricalId) maxHistoricalId = id;
	}
	const preExistingMaxId = maxHistoricalId;

	if (prevParagraphs.length === 0 && activeCentos.length === 0) {
		return repairArticleParagraphIds(typeof newContent === 'string' ? newContent : JSON.stringify(parsedNew), {
			minMaxId: maxHistoricalId,
		});
	}

	// Build anchor table from previous published blocks plus any historical centos.
	const anchorMap = new Map();
	const prevTotal = Math.max(1, prevParagraphs.length);
	prevParagraphs.forEach((para, idx) => {
		const id = parsePositiveParagraphId(para.id);
		if (!id || anchorMap.has(id)) return;
		const text = extractBlockText(para.value);
		anchorMap.set(id, {
			id,
			text,
			normText: normalizeParagraphText(text),
			coreText: normalizeCoreText(text),
			relPos: idx / prevTotal,
			hasCento: false,
			centoTexts: [],
		});
	});

	activeCentos.forEach((cento) => {
		const id = parsePositiveParagraphId(cento && cento.paragraph_id);
		const text = cento && typeof cento.paragraph === 'string' ? cento.paragraph : '';
		const normText = normalizeParagraphText(text);
		if (!id || !normText) return;
		if (anchorMap.has(id)) {
			const existing = anchorMap.get(id);
			existing.hasCento = true;
			if (!existing.centoTexts.includes(text)) existing.centoTexts.push(text);
			if (!existing.normText) {
				existing.text = text;
				existing.normText = normText;
				existing.coreText = normalizeCoreText(text);
			}
		} else {
			anchorMap.set(id, {
				id,
				text,
				normText,
				coreText: normalizeCoreText(text),
				relPos: Math.min(1, Math.max(0, (id - 1) / Math.max(1, maxHistoricalId))),
				hasCento: true,
				centoTexts: [text],
			});
		}
	});

	// Collect incoming text blocks and deduplicate incoming claimed IDs (preferring non-empty blocks).
	const newTextEntries = [];
	parsedNew.forEach((block, blockIndex) => {
		if (!isTextBlock(block)) return;
		const text = extractBlockText(block.value);
		const normText = normalizeParagraphText(text);
		const rawClaimedId = getEffectiveParagraphId(block);
		if (rawClaimedId && rawClaimedId > maxHistoricalId) {
			maxHistoricalId = rawClaimedId;
		}
		newTextEntries.push({
			blockIndex,
			block,
			text,
			normText,
			coreText: normalizeCoreText(text),
			nonEmpty: normText.length > 0,
			rawClaimedId,
			claimedId: null,
			assignedId: null,
			relPos: 0,
		});
	});

	const newTotal = Math.max(1, newTextEntries.length);
	const claimWinnerById = new Map();
	newTextEntries.forEach((entry, idx) => {
		entry.relPos = idx / newTotal;
		if (!entry.rawClaimedId) return;
		const existing = claimWinnerById.get(entry.rawClaimedId);
		if (!existing || (!existing.nonEmpty && entry.nonEmpty)) {
			claimWinnerById.set(entry.rawClaimedId, { idx, nonEmpty: entry.nonEmpty });
		}
	});
	claimWinnerById.forEach(({ idx }, id) => {
		newTextEntries[idx].claimedId = id;
	});

	const lockedAnchorIds = new Set();
	const fuzzyThreshold = Number(options.fuzzyThreshold) || 0.48;

	// Pass 1: Keep in-place IDs whose text still clearly matches the anchor.
	for (const entry of newTextEntries) {
		if (!entry.nonEmpty || !entry.claimedId) continue;
		const anchor = anchorMap.get(entry.claimedId);
		if (!anchor || lockedAnchorIds.has(anchor.id)) continue;
		const sim = maxSimilarityAgainstAnchor(anchor, entry.text);
		if (sim >= 0.55) {
			entry.assignedId = anchor.id;
			lockedAnchorIds.add(anchor.id);
		}
	}

	// Pass 2: Exact normalized text match (then punctuation-insensitive core match for >= 4 chars), tie-broken by relative position.
	for (const anchor of anchorMap.values()) {
		if (lockedAnchorIds.has(anchor.id) || !anchor.normText) continue;
		let bestEntry = null;
		let bestDistance = Infinity;
		for (const entry of newTextEntries) {
			if (entry.assignedId !== null || !entry.nonEmpty) continue;
			const exactNorm = entry.normText === anchor.normText;
			const exactCore = !exactNorm && anchor.coreText.length >= 4 && entry.coreText === anchor.coreText;
			const exactCento = !exactNorm && !exactCore && anchor.centoTexts.some((t) => normalizeParagraphText(t) === entry.normText);
			if (!exactNorm && !exactCore && !exactCento) continue;
			const dist = Math.abs(anchor.relPos - entry.relPos) + (exactNorm || exactCento ? 0 : 0.02);
			if (dist < bestDistance) {
				bestDistance = dist;
				bestEntry = entry;
			}
		}
		if (bestEntry) {
			bestEntry.assignedId = anchor.id;
			lockedAnchorIds.add(anchor.id);
		}
	}

	// Pass 3: Fuzzy text similarity match across remaining unlocked anchors and blocks.
	const candidates = [];
	for (const anchor of anchorMap.values()) {
		if (lockedAnchorIds.has(anchor.id) || !anchor.normText) continue;
		for (const entry of newTextEntries) {
			if (entry.assignedId !== null || !entry.nonEmpty) continue;
			const sim = maxSimilarityAgainstAnchor(anchor, entry.text);
			if (sim >= fuzzyThreshold) {
				const score = sim - 0.03 * Math.abs(anchor.relPos - entry.relPos);
				candidates.push({ anchorId: anchor.id, entry, score });
			}
		}
	}
	candidates.sort((a, b) => b.score - a.score);
	for (const candidate of candidates) {
		if (lockedAnchorIds.has(candidate.anchorId) || candidate.entry.assignedId !== null) continue;
		candidate.entry.assignedId = candidate.anchorId;
		lockedAnchorIds.add(candidate.anchorId);
	}

	// Pass 4: Retain unhijacked in-place IDs on uncommented (or still-related) blocks.
	for (const entry of newTextEntries) {
		if (entry.assignedId !== null || !entry.nonEmpty || !entry.claimedId) continue;
		if (lockedAnchorIds.has(entry.claimedId)) continue;
		const anchor = anchorMap.get(entry.claimedId);
		if (!anchor) {
			if (entry.claimedId > preExistingMaxId) {
				entry.assignedId = entry.claimedId;
				lockedAnchorIds.add(entry.claimedId);
			}
			continue;
		}
		if (!anchor.hasCento || maxSimilarityAgainstCentos(anchor, entry.text) >= 0.35) {
			entry.assignedId = anchor.id;
			lockedAnchorIds.add(anchor.id);
		}
	}

	// Pass 5: Assign fresh monotonic IDs strictly above all historical IDs for remaining new/empty/split blocks.
	for (const entry of newTextEntries) {
		if (entry.assignedId !== null) continue;
		if (entry.claimedId && entry.claimedId > preExistingMaxId && !anchorMap.has(entry.claimedId) && !lockedAnchorIds.has(entry.claimedId)) {
			entry.assignedId = entry.claimedId;
			lockedAnchorIds.add(entry.claimedId);
			if (entry.claimedId > maxHistoricalId) maxHistoricalId = entry.claimedId;
			continue;
		}
		maxHistoricalId += 1;
		entry.assignedId = maxHistoricalId;
		lockedAnchorIds.add(entry.assignedId);
	}

	let changed = typeof newContent !== 'string';
	const outputBlocks = parsedNew.map((block) => (block && typeof block === 'object' ? { ...block } : block));
	for (const entry of newTextEntries) {
		const targetBlock = outputBlocks[entry.blockIndex];
		if (targetBlock.type !== 'text' || targetBlock.id !== entry.assignedId) {
			changed = true;
		}
		targetBlock.type = 'text';
		targetBlock.id = entry.assignedId;
	}

	const serialized = changed ? JSON.stringify(outputBlocks) : newContent;
	return {
		content: serialized,
		blocks: outputBlocks,
		changed,
	};
}

function reconcileArticleCentos(centos, rawContent, articleType = 'richtext', options = {}) {
	const relocateThreshold = Number(options.relocateThreshold) || 0.44;
	const keepThreshold = Number(options.keepThreshold) || 0.55;
	const paragraphs = readerParagraphs(rawContent, articleType).filter((item) => item && item.type === 'text');
	const byId = new Map();
	paragraphs.forEach((para, idx) => {
		byId.set(para.id, { ...para, index: idx });
	});

	const updates = [];
	const stats = {
		total: 0,
		kept: 0,
		relocated: 0,
		unanchored: 0,
		keptUnanchored: 0,
		skippedEmpty: 0,
	};

	for (const cento of Array.isArray(centos) ? centos : []) {
		stats.total += 1;
		const articleCentoId = Number(cento.article_cento_id);
		const currentId = Number(cento.paragraph_id);
		const normalizedCurrentId = Number.isInteger(currentId) && currentId > 0 ? currentId : -1;
		const normCento = normalizeParagraphText(cento.paragraph);

		if (!normCento) {
			stats.skippedEmpty += 1;
			continue;
		}

		const currentPara = normalizedCurrentId > 0 ? byId.get(normalizedCurrentId) : null;
		const currentSim = currentPara ? computeParagraphSimilarity(cento.paragraph, currentPara.value) : 0;

		if (currentPara && currentSim >= keepThreshold) {
			stats.kept += 1;
			continue;
		}

		let bestMatch = null;
		let bestTieDistance = Infinity;
		for (let idx = 0; idx < paragraphs.length; idx += 1) {
			const candidate = paragraphs[idx];
			const sim = computeParagraphSimilarity(cento.paragraph, candidate.value);
			if (sim <= 0) continue;
			const anchorHint = normalizedCurrentId > 0 ? normalizedCurrentId : idx + 1;
			const tieDistance = Math.min(Math.abs(candidate.id - anchorHint), Math.abs(idx + 1 - anchorHint));
			if (
				!bestMatch ||
				sim > bestMatch.sim + 0.005 ||
				(Math.abs(sim - bestMatch.sim) <= 0.005 && tieDistance < bestTieDistance)
			) {
				bestMatch = { id: candidate.id, value: candidate.value, sim };
				bestTieDistance = tieDistance;
			}
		}

		if (bestMatch && bestMatch.sim >= relocateThreshold) {
			if (bestMatch.id === normalizedCurrentId) {
				stats.kept += 1;
			} else {
				stats.relocated += 1;
				updates.push({
					articleCentoId,
					action: 'relocate',
					oldParagraphId: Number.isFinite(currentId) ? currentId : -1,
					newParagraphId: bestMatch.id,
					similarity: Number(bestMatch.sim.toFixed(4)),
				});
			}
			continue;
		}

		if (currentPara && currentSim >= 0.35) {
			stats.kept += 1;
			continue;
		}

		if (normalizedCurrentId > 0) {
			stats.unanchored += 1;
			updates.push({
				articleCentoId,
				action: 'unanchor',
				oldParagraphId: normalizedCurrentId,
				newParagraphId: -1,
				similarity: Number(currentSim.toFixed(4)),
			});
		} else {
			stats.keptUnanchored += 1;
		}
	}

	return { updates, stats };
}

module.exports = {
	computeParagraphSimilarity,
	normalizeCoreText,
	normalizeParagraphText,
	reanchorArticleParagraphIds,
	reconcileArticleCentos,
};
