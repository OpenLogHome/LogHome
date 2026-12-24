let express = require('express');
let { query } = require('../sql.js');
let auth = require('../bin/auth.js');

let router = express.Router();

const FULL_SECONDS = 30 * 60;
const FULL_CHARS = 3000;
const MID_SECONDS = 15 * 60;
const MID_CHARS = 1500;

function safeQuery(sql, params, fallback = []) {
	return query(sql, params).catch(e => {
		console.log('[annual-report query]', e.code || e.message);
		return fallback;
	});
}

function activityLevel(seconds, chars) {
	const s = Math.max(0, Number(seconds || 0));
	const c = Math.max(0, Number(chars || 0));
	if (s <= 0 && c <= 0) return 0;
	if (s >= FULL_SECONDS || c >= FULL_CHARS) return 3;
	if (s >= MID_SECONDS || c >= MID_CHARS) return 2;
	return 1;
}

function longestStreak(dateKeys) {
	const set = new Set(dateKeys);
	let best = 0;
	for (const key of set) {
		const prev = shiftDate(key, -1);
		if (set.has(prev)) continue;
		let len = 1;
		let cursor = shiftDate(key, 1);
		while (set.has(cursor)) { len++; cursor = shiftDate(cursor, 1); }
		if (len > best) best = len;
	}
	return best;
}

function shiftDate(key, days) {
	const d = new Date(key + 'T00:00:00Z');
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

function parseHex(hex) {
	if (!hex || typeof hex !== 'string') return null;
	const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
	if (!m) return null;
	const n = parseInt(m[1], 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
	const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
	return '#' + c(r) + c(g) + c(b);
}

function rgbToHsl(r, g, b) {
	r /= 255; g /= 255; b /= 255;
	const max = Math.max(r, g, b), min = Math.min(r, g, b);
	let h = 0, s = 0;
	const l = (max + min) / 2;
	if (max !== min) {
		const d = max - min;
		s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
		switch (max) {
			case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
			case g: h = ((b - r) / d + 2) / 6; break;
			default: h = ((r - g) / d + 4) / 6; break;
		}
	}
	return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function hslToRgb(h, s, l) {
	h /= 360; s /= 100; l /= 100;
	if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
	const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
	const p = 2 * l - q;
	const hue2rgb = t => {
		if (t < 0) t += 1;
		if (t > 1) t -= 1;
		if (t < 1 / 6) return p + (q - p) * 6 * t;
		if (t < 1 / 2) return q;
		if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
		return p;
	};
	return [Math.round(hue2rgb(h + 1 / 3) * 255), Math.round(hue2rgb(h) * 255), Math.round(hue2rgb(h - 1 / 3) * 255)];
}

function computeReadingColor(coverWall) {
	const rgbs = [];
	for (const item of coverWall) {
		const rgb = parseHex(item.dominant_color);
		if (rgb) rgbs.push(rgb);
	}
	if (!rgbs.length) return null;
	let sr = 0, sg = 0, sb = 0, sw = 0;
	for (const [r, g, b] of rgbs) {
		const [, sat] = rgbToHsl(r, g, b);
		const w = 0.4 + (sat / 100) * 1.4;
		sr += r * w; sg += g * w; sb += b * w; sw += w;
	}
	const avg = [sr / sw, sg / sw, sb / sw];
	const [h, s, l] = rgbToHsl(avg[0], avg[1], avg[2]);
	// Lift saturation & lightness gently so the color shines cleanly on screen
	const vividS = Math.max(38, Math.min(76, s + 16));
	const vividL = Math.max(46, Math.min(64, l < 36 ? 52 : l));
	const primaryRgb = hslToRgb(h, vividS, vividL);
	const secondaryRgb = hslToRgb((h + 34) % 360, Math.max(32, vividS - 8), Math.max(34, vividL - 14));

	let nameKey = 'moonSilver';
	if (s < 5) nameKey = 'moonSilver';
	else if (h < 22 || h >= 342) nameKey = 'terracotta';
	else if (h < 56) nameKey = 'amberDusk';
	else if (h < 175) nameKey = 'pineTeal';
	else if (h < 238) nameKey = 'coastBlue';
	else if (h < 296) nameKey = 'wisteriaNight';
	else nameKey = 'sakuraMist';

	return {
		hex: rgbToHex(primaryRgb[0], primaryRgb[1], primaryRgb[2]),
		secondary_hex: rgbToHex(secondaryRgb[0], secondaryRgb[1], secondaryRgb[2]),
		hue: h,
		name_key: nameKey,
		sample_count: rgbs.length,
	};
}

function computePeakSlot(hours) {
	const total = hours.reduce((a, b) => a + b, 0);
	if (total <= 0) return null;
	let bestStart = 0, bestSum = -1;
	for (let h = 0; h < 24; h++) {
		const sum = hours[h] + hours[(h + 1) % 24];
		if (sum > bestSum) { bestSum = sum; bestStart = h; }
	}
	const end = (bestStart + 2) % 24;
	let period = 'night';
	if (bestStart >= 5 && bestStart < 8) period = 'dawn';
	else if (bestStart >= 8 && bestStart < 11) period = 'morning';
	else if (bestStart >= 11 && bestStart < 14) period = 'noon';
	else if (bestStart >= 14 && bestStart < 17) period = 'afternoon';
	else if (bestStart >= 17 && bestStart < 20) period = 'dusk';
	return { start_hour: bestStart, end_hour: end, period, count: bestSum };
}

async function buildUser(userId) {
	const rows = await query(
		'SELECT user_id, `name`, avatar_url, register_time FROM users WHERE user_id = ?',
		[userId],
	);
	const row = rows[0] || {};
	let registerDate = null, daysRegistered = 0, yearsWithUs = 1;
	if (row.register_time) {
		const stats = await query(
			"SELECT DATE_FORMAT(register_time, '%Y-%m-%d') AS d, DATEDIFF(CURDATE(), DATE(register_time)) AS days, YEAR(CURDATE()) - YEAR(register_time) + 1 AS years FROM users WHERE user_id = ?",
			[userId],
		);
		registerDate = stats[0].d;
		daysRegistered = Math.max(0, Number(stats[0].days || 0));
		yearsWithUs = Math.max(1, Number(stats[0].years || 1));
	}
	return {
		user_id: Number(row.user_id || userId),
		name: row.name || '原木居民',
		avatar_url: row.avatar_url || '',
		register_date: registerDate,
		days_registered: daysRegistered,
		years_with_us: yearsWithUs,
	};
}

async function buildReading(userId, from, to, fromDate, toDate) {
	const [
		books, chapters, metric, words, topGenres,
		topByProgress, topByComment, topByTip, topByHistory,
		lateReadDates, lateWriteDates, lateCommentDates,
		lateReadLatest, lateWriteLatest, lateCommentLatest,
		monthly, coverWallRows, readRankRows, centoCountRows, centoSamples,
		hoursWrite, hoursComment, hoursTip, hoursRead,
	] = await Promise.all([
		safeQuery(
			'SELECT COUNT(*) AS c FROM user_reading_history rh JOIN novels n ON n.novel_id = rh.novel_id WHERE rh.user_id = ? AND rh.updated_at >= ? AND rh.updated_at < ? AND n.deleted = 0',
			[userId, from, to], [{ c: 0 }],
		),
		safeQuery(
			'SELECT COUNT(*) AS c, COALESCE(SUM(duration_sec), 0) AS s FROM article_reading_progress WHERE user_id = ? AND updated_at >= ? AND updated_at < ? AND progress > 0',
			[userId, from, to], [{ c: 0, s: 0 }],
		),
		safeQuery(
			'SELECT COALESCE(SUM(read_seconds), 0) AS s FROM user_metric_daily WHERE user_id = ? AND date_key >= ? AND date_key <= ?',
			[userId, fromDate, toDate], [{ s: 0 }],
		),
		safeQuery(
			'SELECT COALESCE(SUM(a.text_count), 0) AS w FROM article_reading_progress arp JOIN articles a ON a.article_id = arp.article_id WHERE arp.user_id = ? AND arp.updated_at >= ? AND arp.updated_at < ? AND arp.progress >= 0.5 AND a.deleted = 0',
			[userId, from, to], [{ w: 0 }],
		),
		safeQuery(
			'SELECT t.tag_name, COUNT(*) AS c FROM user_reading_history rh JOIN novel_tag nt ON nt.novel_id = rh.novel_id JOIN tags t ON t.tag_id = nt.tag_id AND t.is_deleted = 0 WHERE rh.user_id = ? AND rh.updated_at >= ? AND rh.updated_at < ? GROUP BY t.tag_id, t.tag_name ORDER BY c DESC LIMIT 5',
			[userId, from, to],
		),
		// Top book candidates (progress -> comments -> tipping -> reading history)
		safeQuery(
			'SELECT n.novel_id, n.`name`, n.picUrl, u.`name` AS author_name, idc.dominant_color, COALESCE(SUM(arp.duration_sec), 0) AS s, COUNT(*) AS c FROM article_reading_progress arp JOIN articles a ON a.article_id = arp.article_id JOIN novels n ON n.novel_id = a.novel_id LEFT JOIN users u ON u.user_id = n.author_id LEFT JOIN image_dominant_colors idc ON idc.image_url = n.picUrl WHERE arp.user_id = ? AND arp.updated_at >= ? AND arp.updated_at < ? AND n.deleted = 0 GROUP BY n.novel_id, n.`name`, n.picUrl, u.`name`, idc.dominant_color ORDER BY s DESC LIMIT 1',
			[userId, from, to],
		),
		safeQuery(
			'SELECT n.novel_id, n.`name`, n.picUrl, u.`name` AS author_name, idc.dominant_color, COUNT(*) AS c FROM novel_comments nc JOIN novels n ON n.novel_id = nc.novel_id LEFT JOIN users u ON u.user_id = n.author_id LEFT JOIN image_dominant_colors idc ON idc.image_url = n.picUrl WHERE nc.user_id = ? AND nc.deleted = 0 AND nc.comment_time >= ? AND nc.comment_time < ? AND n.deleted = 0 GROUP BY n.novel_id, n.`name`, n.picUrl, u.`name`, idc.dominant_color ORDER BY c DESC LIMIT 1',
			[userId, from, to],
		),
		safeQuery(
			'SELECT n.novel_id, n.`name`, n.picUrl, u.`name` AS author_name, idc.dominant_color, COUNT(*) AS c, COALESCE(SUM(t.item_cost), 0) AS cost FROM tipping t JOIN novels n ON n.novel_id = t.novel_id LEFT JOIN users u ON u.user_id = n.author_id LEFT JOIN image_dominant_colors idc ON idc.image_url = n.picUrl WHERE t.from_id = ? AND t.tipping_time >= ? AND t.tipping_time < ? AND n.deleted = 0 GROUP BY n.novel_id, n.`name`, n.picUrl, u.`name`, idc.dominant_color ORDER BY cost DESC, c DESC LIMIT 1',
			[userId, from, to],
		),
		safeQuery(
			'SELECT n.novel_id, n.`name`, n.picUrl, u.`name` AS author_name, idc.dominant_color, COALESCE(rh.last_article_chapter, 0) AS chap FROM user_reading_history rh JOIN novels n ON n.novel_id = rh.novel_id LEFT JOIN users u ON u.user_id = n.author_id LEFT JOIN image_dominant_colors idc ON idc.image_url = n.picUrl WHERE rh.user_id = ? AND rh.updated_at >= ? AND rh.updated_at < ? AND n.deleted = 0 ORDER BY rh.last_article_chapter DESC, rh.updated_at DESC LIMIT 1',
			[userId, from, to],
		),
		// Late night dates across reading, writing, and comments (00:00 - 05:59)
		safeQuery(
			"SELECT DISTINCT DATE_FORMAT(updated_at, '%Y-%m-%d') AS d FROM article_reading_progress WHERE user_id = ? AND updated_at >= ? AND updated_at < ? AND HOUR(updated_at) BETWEEN 0 AND 5",
			[userId, from, to],
		),
		safeQuery(
			"SELECT DISTINCT DATE_FORMAT(created_at, '%Y-%m-%d') AS d FROM novel_writing_activity_reports WHERE user_id = ? AND created_at >= ? AND created_at < ? AND HOUR(created_at) BETWEEN 0 AND 5",
			[userId, from, to],
		),
		safeQuery(
			"SELECT DISTINCT DATE_FORMAT(comment_time, '%Y-%m-%d') AS d FROM novel_comments WHERE user_id = ? AND deleted = 0 AND comment_time >= ? AND comment_time < ? AND HOUR(comment_time) BETWEEN 0 AND 5",
			[userId, from, to],
		),
		safeQuery(
			"SELECT DATE_FORMAT(arp.updated_at, '%Y-%m-%d') AS d, HOUR(arp.updated_at) AS h, MINUTE(arp.updated_at) AS mi, n.`name` AS book_name, arp.updated_at AS ts FROM article_reading_progress arp JOIN articles a ON a.article_id = arp.article_id JOIN novels n ON n.novel_id = a.novel_id WHERE arp.user_id = ? AND arp.updated_at >= ? AND arp.updated_at < ? AND HOUR(arp.updated_at) BETWEEN 0 AND 5 ORDER BY arp.updated_at DESC LIMIT 1",
			[userId, from, to],
		),
		safeQuery(
			"SELECT DATE_FORMAT(r.created_at, '%Y-%m-%d') AS d, HOUR(r.created_at) AS h, MINUTE(r.created_at) AS mi, n.`name` AS book_name, r.written_chars AS chars, r.created_at AS ts FROM novel_writing_activity_reports r JOIN novels n ON n.novel_id = r.novel_id WHERE r.user_id = ? AND r.created_at >= ? AND r.created_at < ? AND HOUR(r.created_at) BETWEEN 0 AND 5 ORDER BY r.created_at DESC LIMIT 1",
			[userId, from, to],
		),
		safeQuery(
			"SELECT DATE_FORMAT(nc.comment_time, '%Y-%m-%d') AS d, HOUR(nc.comment_time) AS h, MINUTE(nc.comment_time) AS mi, n.`name` AS book_name, nc.comment_time AS ts FROM novel_comments nc JOIN novels n ON n.novel_id = nc.novel_id WHERE nc.user_id = ? AND nc.deleted = 0 AND nc.comment_time >= ? AND nc.comment_time < ? AND HOUR(nc.comment_time) BETWEEN 0 AND 5 ORDER BY nc.comment_time DESC LIMIT 1",
			[userId, from, to],
		),
		// Monthly reading seconds
		safeQuery(
			'SELECT MONTH(date_key) AS m, COALESCE(SUM(read_seconds), 0) AS s FROM user_metric_daily WHERE user_id = ? AND date_key >= ? AND date_key <= ? GROUP BY MONTH(date_key)',
			[userId, fromDate, toDate],
		),
		// Cover wall + dominant colors (up to 12 books touched this year)
		safeQuery(
			'SELECT n.novel_id, n.`name`, n.picUrl, idc.dominant_color FROM user_reading_history rh JOIN novels n ON n.novel_id = rh.novel_id LEFT JOIN image_dominant_colors idc ON idc.image_url = n.picUrl WHERE rh.user_id = ? AND rh.updated_at >= ? AND rh.updated_at < ? AND n.deleted = 0 ORDER BY rh.updated_at DESC LIMIT 12',
			[userId, from, to],
		),
		// Reading percentile across active readers
		safeQuery(
			'SELECT user_id, COALESCE(SUM(read_seconds), 0) AS s FROM user_metric_daily WHERE date_key >= ? AND date_key <= ? GROUP BY user_id HAVING s > 0',
			[fromDate, toDate],
		),
		// Cento (book highlights / quotes)
		safeQuery(
			'SELECT COUNT(*) AS c FROM article_cento WHERE user_id = ? AND is_delete = 0',
			[userId], [{ c: 0 }],
		),
		safeQuery(
			'SELECT ac.paragraph, n.`name` AS book_name FROM article_cento ac JOIN articles a ON a.article_id = ac.article_id JOIN novels n ON n.novel_id = a.novel_id WHERE ac.user_id = ? AND ac.is_delete = 0 AND n.deleted = 0 AND CHAR_LENGTH(TRIM(ac.paragraph)) BETWEEN 8 AND 64 ORDER BY ac.article_cento_id DESC LIMIT 5',
			[userId],
		),
		// 24h activity distribution
		safeQuery(
			'SELECT HOUR(created_at) AS h, COUNT(*) AS c FROM novel_writing_activity_reports WHERE user_id = ? AND created_at >= ? AND created_at < ? GROUP BY HOUR(created_at)',
			[userId, from, to],
		),
		safeQuery(
			'SELECT HOUR(comment_time) AS h, COUNT(*) AS c FROM novel_comments WHERE user_id = ? AND deleted = 0 AND comment_time >= ? AND comment_time < ? GROUP BY HOUR(comment_time)',
			[userId, from, to],
		),
		safeQuery(
			'SELECT HOUR(tipping_time) AS h, COUNT(*) AS c FROM tipping WHERE from_id = ? AND tipping_time >= ? AND tipping_time < ? GROUP BY HOUR(tipping_time)',
			[userId, from, to],
		),
		safeQuery(
			'SELECT HOUR(updated_at) AS h, COUNT(*) AS c FROM article_reading_progress WHERE user_id = ? AND updated_at >= ? AND updated_at < ? GROUP BY HOUR(updated_at)',
			[userId, from, to],
		),
	]);

	const metricSeconds = Number(metric[0]?.s || 0);
	const chapterSeconds = Number(chapters[0]?.s || 0);
	const readingSeconds = metricSeconds > 0 ? metricSeconds : chapterSeconds;
	const monthlySeconds = new Array(12).fill(0);
	for (const row of monthly) monthlySeconds[Number(row.m) - 1] = Number(row.s || 0);

	// Resolve top book with multi-source fallback
	let topBook = null;
	if (topByProgress[0] && Number(topByProgress[0].s) > 0) {
		const t = topByProgress[0];
		topBook = {
			novel_id: Number(t.novel_id), name: t.name, pic_url: t.picUrl || '',
			author_name: t.author_name || '', dominant_color: t.dominant_color || '',
			reading_seconds: Number(t.s), chapters_read: Number(t.c), reason: 'duration',
		};
	} else if (topByComment[0] && Number(topByComment[0].c) > 0) {
		const t = topByComment[0];
		topBook = {
			novel_id: Number(t.novel_id), name: t.name, pic_url: t.picUrl || '',
			author_name: t.author_name || '', dominant_color: t.dominant_color || '',
			reading_seconds: 0, chapters_read: 0, interactions: Number(t.c), reason: 'comments',
		};
	} else if (topByTip[0] && Number(topByTip[0].c) > 0) {
		const t = topByTip[0];
		topBook = {
			novel_id: Number(t.novel_id), name: t.name, pic_url: t.picUrl || '',
			author_name: t.author_name || '', dominant_color: t.dominant_color || '',
			reading_seconds: 0, chapters_read: 0, interactions: Number(t.c), reason: 'tipping',
		};
	} else if (topByHistory[0]) {
		const t = topByHistory[0];
		topBook = {
			novel_id: Number(t.novel_id), name: t.name, pic_url: t.picUrl || '',
			author_name: t.author_name || '', dominant_color: t.dominant_color || '',
			reading_seconds: 0, chapters_read: Number(t.chap || 0), reason: 'history',
		};
	}

	// Merge late night dates & pick latest event
	const lateDateSet = new Set([
		...lateReadDates.map(r => r.d),
		...lateWriteDates.map(r => r.d),
		...lateCommentDates.map(r => r.d),
	]);
	const lateCandidates = [];
	if (lateReadLatest[0]) lateCandidates.push({ ...lateReadLatest[0], kind: 'reading', chars: 0 });
	if (lateWriteLatest[0]) lateCandidates.push({ ...lateWriteLatest[0], kind: 'writing', chars: Number(lateWriteLatest[0].chars || 0) });
	if (lateCommentLatest[0]) lateCandidates.push({ ...lateCommentLatest[0], kind: 'comment', chars: 0 });
	lateCandidates.sort((a, b) => new Date(b.ts) - new Date(a.ts));
	const late = lateCandidates[0] || null;

	// Genres with percentages
	const genreTotal = topGenres.reduce((acc, g) => acc + Number(g.c || 0), 0);
	const genresList = topGenres.map(g => ({
		name: g.tag_name,
		count: Number(g.c || 0),
		pct: genreTotal > 0 ? Math.max(1, Math.round((Number(g.c || 0) / genreTotal) * 100)) : 0,
	}));

	// Cover wall & reading color
	const coverWall = coverWallRows.map(row => ({
		novel_id: Number(row.novel_id),
		name: row.name || '',
		pic_url: row.picUrl || '',
		dominant_color: row.dominant_color || '',
	}));
	const readingColor = computeReadingColor(coverWall);

	// Reading percentile
	let readingPercentile = 0;
	if (readingSeconds > 0 && readRankRows.length >= 2) {
		const lower = readRankRows.filter(r => Number(r.s) < readingSeconds).length;
		readingPercentile = Math.min(99, Math.round((lower / readRankRows.length) * 100));
	}

	// 24h activity distribution
	const activeHours = new Array(24).fill(0);
	for (const list of [hoursWrite, hoursComment, hoursTip, hoursRead]) {
		for (const row of list) {
			const h = Number(row.h);
			if (h >= 0 && h < 24) activeHours[h] += Number(row.c || 0);
		}
	}

	return {
		books_touched: Number(books[0]?.c || 0),
		chapters_read: Number(chapters[0]?.c || 0),
		reading_seconds: readingSeconds,
		words_read: Number(words[0]?.w || 0),
		favorite_genre: genresList[0] ? genresList[0].name : null,
		top_genres: genresList,
		top_book: topBook,
		late_night: {
			count: lateDateSet.size,
			latest: late ? {
				date: late.d,
				hour: Number(late.h),
				minute: Number(late.mi || 0),
				book_name: late.book_name || '',
				kind: late.kind,
				chars: late.chars || 0,
			} : null,
		},
		monthly_seconds: monthlySeconds,
		cover_wall: coverWall,
		reading_color: readingColor,
		reading_percentile: readingPercentile,
		centos: {
			count: Number(centoCountRows[0]?.c || 0),
			highlights: centoSamples.map(s => ({
				text: String(s.paragraph || '').trim(),
				book_name: s.book_name || '',
			})),
		},
		active_hours: activeHours,
		peak_slot: computePeakSlot(activeHours),
	};
}

async function buildWriting(userId, from, to, fromDate, toDate) {
	const [daily, published, created, topNovel, writeRankRows, rankedNovelsRows] = await Promise.all([
		safeQuery(
			"SELECT DATE_FORMAT(activity_date, '%Y-%m-%d') AS d, COALESCE(SUM(active_seconds), 0) AS s, COALESCE(SUM(written_chars), 0) AS c FROM novel_writing_activity_daily WHERE user_id = ? AND activity_date >= ? AND activity_date <= ? GROUP BY activity_date ORDER BY activity_date ASC",
			[userId, fromDate, toDate],
		),
		safeQuery(
			"SELECT COUNT(*) AS c FROM articles a JOIN novels n ON n.novel_id = a.novel_id WHERE n.author_id = ? AND a.is_draft = 0 AND a.deleted = 0 AND n.deleted = 0 AND a.article_type NOT IN ('spliter', 'worldVocabulary', 'worldOutline') AND a.update_time >= ? AND a.update_time < ?",
			[userId, from, to], [{ c: 0 }],
		),
		safeQuery(
			'SELECT COUNT(*) AS c FROM novels WHERE author_id = ? AND deleted = 0 AND create_time >= ? AND create_time < ?',
			[userId, from, to], [{ c: 0 }],
		),
		safeQuery(
			'SELECT n.novel_id, n.`name`, COALESCE(SUM(d.written_chars), 0) AS c FROM novel_writing_activity_daily d JOIN novels n ON n.novel_id = d.novel_id WHERE d.user_id = ? AND d.activity_date >= ? AND d.activity_date <= ? AND n.deleted = 0 GROUP BY n.novel_id, n.`name` ORDER BY c DESC LIMIT 1',
			[userId, fromDate, toDate],
		),
		safeQuery(
			'SELECT user_id, COALESCE(SUM(written_chars), 0) AS c FROM novel_writing_activity_daily WHERE activity_date >= ? AND activity_date <= ? GROUP BY user_id HAVING c > 0',
			[fromDate, toDate],
		),
		safeQuery(
			"SELECT reh.novel_id, n.`name`, reh.board, DATE_FORMAT(MIN(reh.first_seen_at), '%Y-%m-%d') AS first_seen FROM rank_entry_history reh JOIN novels n ON n.novel_id = reh.novel_id WHERE n.author_id = ? AND n.deleted = 0 AND reh.first_seen_at >= ? AND reh.first_seen_at < ? GROUP BY reh.novel_id, n.`name`, reh.board ORDER BY first_seen ASC LIMIT 3",
			[userId, from, to],
		),
	]);
	const calendar = daily.map(row => ({
		date: row.d,
		chars: Number(row.c || 0),
		seconds: Number(row.s || 0),
		level: activityLevel(row.s, row.c) + 1,
	}));
	const monthlyChars = new Array(12).fill(0);
	const weekdayChars = new Array(7).fill(0);
	let totalChars = 0, totalSeconds = 0, bestDay = null;
	for (const day of calendar) {
		totalChars += day.chars;
		totalSeconds += day.seconds;
		monthlyChars[Number(day.date.slice(5, 7)) - 1] += day.chars;
		const wd = (new Date(day.date + 'T00:00:00Z').getUTCDay() + 6) % 7;
		weekdayChars[wd] += day.chars;
		if (!bestDay || day.chars > bestDay.chars) bestDay = { date: day.date, chars: day.chars };
	}
	let writingPercentile = 0;
	if (totalChars > 0 && writeRankRows.length >= 2) {
		const lower = writeRankRows.filter(r => Number(r.c) < totalChars).length;
		writingPercentile = Math.min(99, Math.round((lower / writeRankRows.length) * 100));
	}
	const top = topNovel[0];
	return {
		active_days: calendar.length,
		total_chars: totalChars,
		total_seconds: totalSeconds,
		longest_streak: longestStreak(calendar.map(d => d.date)),
		best_day: bestDay && bestDay.chars > 0 ? bestDay : null,
		chapters_published: Number(published[0]?.c || 0),
		novels_created: Number(created[0]?.c || 0),
		calendar,
		monthly_chars: monthlyChars,
		weekday_chars: weekdayChars,
		writing_percentile: writingPercentile,
		ranked_novels: rankedNovelsRows.map(r => ({
			novel_id: Number(r.novel_id),
			name: r.name || '',
			board: r.board || '',
			first_seen: r.first_seen || '',
		})),
		top_novel: top && Number(top.c) > 0 ? { novel_id: Number(top.novel_id), name: top.name, chars: Number(top.c) } : null,
	};
}

async function buildCommunity(userId, from, to, fromDate, toDate) {
	const [
		comments, novelLikes, postLikes, commentLikes, praise, given, followers, posts,
		tipGiven, tipGivenTopItem, tipGivenTopBook, tipReceived, shareStats, achRows,
	] = await Promise.all([
		safeQuery(
			'SELECT (SELECT COUNT(*) FROM novel_comments WHERE user_id = ? AND deleted = 0 AND comment_time >= ? AND comment_time < ?) + (SELECT COUNT(*) FROM comm_comments WHERE user_id = ? AND status = 1 AND create_time >= ? AND create_time < ?) AS c',
			[userId, from, to, userId, from, to], [{ c: 0 }],
		),
		safeQuery(
			'SELECT COUNT(*) AS c FROM novel_nice nn JOIN novels n ON n.novel_id = nn.novel_id WHERE n.author_id = ? AND nn.`date` >= ? AND nn.`date` <= ?',
			[userId, fromDate, toDate], [{ c: 0 }],
		),
		safeQuery(
			"SELECT COUNT(*) AS c FROM comm_likes l JOIN comm_posts p ON p.post_id = l.target_id WHERE l.target_type = '1' AND p.user_id = ? AND l.create_time >= ? AND l.create_time < ?",
			[userId, from, to], [{ c: 0 }],
		),
		safeQuery(
			"SELECT COUNT(*) AS c FROM comm_likes l JOIN comm_comments cc ON cc.comment_id = l.target_id WHERE l.target_type = '2' AND cc.user_id = ? AND l.create_time >= ? AND l.create_time < ?",
			[userId, from, to], [{ c: 0 }],
		),
		safeQuery(
			'SELECT COUNT(*) AS c FROM novel_comments_praise p JOIN novel_comments c ON c.essay_comment_id = p.novel_comment_id WHERE p.type = 0 AND c.user_id = ? AND c.deleted = 0 AND c.comment_time >= ? AND c.comment_time < ?',
			[userId, from, to], [{ c: 0 }],
		),
		safeQuery(
			'SELECT (SELECT COUNT(*) FROM comm_likes WHERE user_id = ? AND create_time >= ? AND create_time < ?) + (SELECT COUNT(*) FROM novel_nice WHERE user_id = ? AND `date` >= ? AND `date` <= ?) AS c',
			[userId, from, to, userId, fromDate, toDate], [{ c: 0 }],
		),
		safeQuery('SELECT COUNT(*) AS c FROM user_follow WHERE follow_id = ?', [userId], [{ c: 0 }]),
		safeQuery(
			'SELECT COUNT(*) AS c FROM comm_posts WHERE user_id = ? AND status = 1 AND create_time >= ? AND create_time < ?',
			[userId, from, to], [{ c: 0 }],
		),
		// Tipping given & received
		safeQuery(
			'SELECT COUNT(*) AS c, COALESCE(SUM(item_cost), 0) AS cost FROM tipping WHERE from_id = ? AND tipping_time >= ? AND tipping_time < ?',
			[userId, from, to], [{ c: 0, cost: 0 }],
		),
		safeQuery(
			'SELECT item_name, COUNT(*) AS c FROM tipping WHERE from_id = ? AND tipping_time >= ? AND tipping_time < ? GROUP BY item_name ORDER BY c DESC LIMIT 1',
			[userId, from, to],
		),
		safeQuery(
			'SELECT n.`name` AS book_name, COUNT(*) AS c FROM tipping t JOIN novels n ON n.novel_id = t.novel_id WHERE t.from_id = ? AND t.tipping_time >= ? AND t.tipping_time < ? AND n.deleted = 0 GROUP BY n.novel_id, n.`name` ORDER BY c DESC LIMIT 1',
			[userId, from, to],
		),
		safeQuery(
			'SELECT COUNT(*) AS c, COUNT(DISTINCT t.from_id) AS fans, COALESCE(SUM(t.item_cost), 0) AS cost FROM tipping t JOIN novels n ON n.novel_id = t.novel_id WHERE n.author_id = ? AND t.tipping_time >= ? AND t.tipping_time < ?',
			[userId, from, to], [{ c: 0, fans: 0, cost: 0 }],
		),
		// Share codes
		safeQuery(
			'SELECT COUNT(*) AS c, COALESCE(SUM(use_count), 0) AS opens FROM share_codes WHERE share_user_id = ? AND created_at >= ? AND created_at < ?',
			[userId, from, to], [{ c: 0, opens: 0 }],
		),
		// Achievements unlocked this year
		safeQuery(
			"SELECT ad.title, ad.badge_image_url, DATE_FORMAT(ua.granted_at, '%Y-%m-%d') AS d FROM user_achievements ua JOIN achievement_definitions ad ON ad.achievement_id = ua.achievement_id WHERE ua.user_id = ? AND ua.granted_at >= ? AND ua.granted_at < ? ORDER BY ua.granted_at DESC LIMIT 6",
			[userId, from, to],
		),
	]);
	return {
		comments_made: Number(comments[0]?.c || 0),
		likes_received: Number(novelLikes[0]?.c || 0) + Number(postLikes[0]?.c || 0) + Number(commentLikes[0]?.c || 0) + Number(praise[0]?.c || 0),
		likes_given: Number(given[0]?.c || 0),
		followers: Number(followers[0]?.c || 0),
		posts_made: Number(posts[0]?.c || 0),
		tipping_given: {
			count: Number(tipGiven[0]?.c || 0),
			total_cost: Number(tipGiven[0]?.cost || 0),
			top_item: tipGivenTopItem[0]?.item_name || '',
			top_book_name: tipGivenTopBook[0]?.book_name || '',
		},
		tipping_received: {
			count: Number(tipReceived[0]?.c || 0),
			fans_count: Number(tipReceived[0]?.fans || 0),
			total_cost: Number(tipReceived[0]?.cost || 0),
		},
		shares: {
			count: Number(shareStats[0]?.c || 0),
			opens: Number(shareStats[0]?.opens || 0),
		},
		achievements: {
			count: achRows.length,
			items: achRows.map(a => ({
				title: a.title || '',
				badge_image_url: a.badge_image_url || '',
				granted_at: a.d || '',
			})),
		},
	};
}

async function buildForest(userId, from, to) {
	const [orbs, harvests, redstone, bank, stolenAgg, topTarget, robbedAgg, topRaider] = await Promise.all([
		safeQuery(
			"SELECT COALESCE(SUM(reward), 0) AS e FROM tree_exp_orbs WHERE user_id = ? AND status = 'collected' AND collected_at >= ? AND collected_at < ?",
			[userId, from, to], [{ e: 0 }],
		),
		safeQuery(
			'SELECT COUNT(*) AS c FROM treeplant WHERE user_id = ? AND is_gotten = 1 AND plant_time >= ? AND plant_time < ?',
			[userId, from, to], [{ c: 0 }],
		),
		safeQuery(
			'SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) AS earned, COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0) AS spent FROM redstone_transactions WHERE user_id = ? AND created_at >= ? AND created_at < ?',
			[userId, from, to], [{ earned: 0, spent: 0 }],
		),
		safeQuery('SELECT redstone FROM user_bank WHERE user_id = ?', [userId]),
		// Tree EXP steal easter egg
		safeQuery(
			'SELECT COUNT(*) AS c, COALESCE(SUM(reward), 0) AS exp FROM tree_exp_steal_records WHERE source_user_id = ? AND created_at >= ? AND created_at < ?',
			[userId, from, to], [{ c: 0, exp: 0 }],
		),
		safeQuery(
			'SELECT u.`name`, COUNT(*) AS c FROM tree_exp_steal_records r JOIN users u ON u.user_id = r.target_user_id WHERE r.source_user_id = ? AND r.created_at >= ? AND r.created_at < ? GROUP BY r.target_user_id, u.`name` ORDER BY c DESC LIMIT 1',
			[userId, from, to],
		),
		safeQuery(
			'SELECT COUNT(*) AS c FROM tree_exp_steal_records WHERE target_user_id = ? AND created_at >= ? AND created_at < ?',
			[userId, from, to], [{ c: 0 }],
		),
		safeQuery(
			'SELECT u.`name`, COUNT(*) AS c FROM tree_exp_steal_records r JOIN users u ON u.user_id = r.source_user_id WHERE r.target_user_id = ? AND r.created_at >= ? AND r.created_at < ? GROUP BY r.source_user_id, u.`name` ORDER BY c DESC LIMIT 1',
			[userId, from, to],
		),
	]);
	return {
		tree_exp: Number(orbs[0]?.e || 0),
		harvest_count: Number(harvests[0]?.c || 0),
		redstone_earned: Number(redstone[0]?.earned || 0),
		redstone_spent: Number(redstone[0]?.spent || 0),
		redstone_balance: bank[0] ? Number(bank[0].redstone || 0) : 0,
		steal: {
			stolen_count: Number(stolenAgg[0]?.c || 0),
			stolen_exp: Number(stolenAgg[0]?.exp || 0),
			top_target: topTarget[0] ? { name: topTarget[0].name || '原木居民', count: Number(topTarget[0].c || 0) } : null,
			robbed_count: Number(robbedAgg[0]?.c || 0),
			top_raider: topRaider[0] ? { name: topRaider[0].name || '原木居民', count: Number(topRaider[0].c || 0) } : null,
		},
	};
}

const EMPTY_READING = { books_touched: 0, chapters_read: 0, reading_seconds: 0, words_read: 0, favorite_genre: null, top_genres: [], top_book: null, late_night: { count: 0, latest: null }, monthly_seconds: new Array(12).fill(0), cover_wall: [], reading_color: null, reading_percentile: 0, centos: { count: 0, highlights: [] }, active_hours: new Array(24).fill(0), peak_slot: null };
const EMPTY_WRITING = { active_days: 0, total_chars: 0, total_seconds: 0, longest_streak: 0, best_day: null, chapters_published: 0, novels_created: 0, calendar: [], monthly_chars: new Array(12).fill(0), weekday_chars: new Array(7).fill(0), writing_percentile: 0, ranked_novels: [], top_novel: null };
const EMPTY_COMMUNITY = { comments_made: 0, likes_received: 0, likes_given: 0, followers: 0, posts_made: 0, tipping_given: { count: 0, total_cost: 0, top_item: '', top_book_name: '' }, tipping_received: { count: 0, fans_count: 0, total_cost: 0 }, shares: { count: 0, opens: 0 }, achievements: { count: 0, items: [] } };
const EMPTY_FOREST = { tree_exp: 0, harvest_count: 0, redstone_earned: 0, redstone_spent: 0, redstone_balance: 0, steal: { stolen_count: 0, stolen_exp: 0, top_target: null, robbed_count: 0, top_raider: null } };

router.get('/', auth, async (req, res) => {
	const userId = Number(req.user[0].user_id);
	const currentYear = new Date().getFullYear();
	const year = req.query.year == null ? currentYear : Number(req.query.year);
	if (!Number.isInteger(year) || year < 2020 || year > currentYear) {
		return res.status(400).json({ msg: 'invalid year' });
	}
	const from = year + '-01-01 00:00:00';
	const to = (year + 1) + '-01-01 00:00:00';
	const fromDate = year + '-01-01';
	const toDate = year + '-12-31';
	try {
		const [user, reading, writing, community, forest] = await Promise.all([
			buildUser(userId).catch(e => { console.log('[annual-report user]', e.code || e.message); return { user_id: userId, name: '原木居民', avatar_url: '', register_date: null, days_registered: 0, years_with_us: 1 }; }),
			buildReading(userId, from, to, fromDate, toDate).catch(e => { console.log('[annual-report reading]', e.code || e.message); return EMPTY_READING; }),
			buildWriting(userId, from, to, fromDate, toDate).catch(e => { console.log('[annual-report writing]', e.code || e.message); return EMPTY_WRITING; }),
			buildCommunity(userId, from, to, fromDate, toDate).catch(e => { console.log('[annual-report community]', e.code || e.message); return EMPTY_COMMUNITY; }),
			buildForest(userId, from, to).catch(e => { console.log('[annual-report forest]', e.code || e.message); return EMPTY_FOREST; }),
		]);
		res.set('Cache-Control', 'no-store');
		res.json({ year, generated_at: new Date().toISOString(), user, reading, writing, community, forest });
	} catch (e) {
		console.log('[annual-report]', e);
		res.status(500).json({ msg: 'annual report unavailable' });
	}
});

module.exports = router;
