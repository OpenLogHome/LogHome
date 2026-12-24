let express = require('express');
let { query } = require('../sql.js');
let auth = require('../bin/auth.js');

let router = express.Router();

const FULL_SECONDS = 30 * 60;
const FULL_CHARS = 3000;
const MID_SECONDS = 15 * 60;
const MID_CHARS = 1500;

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
	const [books, chapters, metric, words, genre, topBook, lateCount, lateLatest, monthly] = await Promise.all([
		query(
			'SELECT COUNT(*) AS c FROM user_reading_history rh JOIN novels n ON n.novel_id = rh.novel_id WHERE rh.user_id = ? AND rh.updated_at >= ? AND rh.updated_at < ? AND n.deleted = 0',
			[userId, from, to],
		),
		query(
			'SELECT COUNT(*) AS c, COALESCE(SUM(duration_sec), 0) AS s FROM article_reading_progress WHERE user_id = ? AND updated_at >= ? AND updated_at < ? AND progress > 0',
			[userId, from, to],
		),
		query(
			'SELECT COALESCE(SUM(read_seconds), 0) AS s FROM user_metric_daily WHERE user_id = ? AND date_key >= ? AND date_key <= ?',
			[userId, fromDate, toDate],
		),
		query(
			'SELECT COALESCE(SUM(a.text_count), 0) AS w FROM article_reading_progress arp JOIN articles a ON a.article_id = arp.article_id WHERE arp.user_id = ? AND arp.updated_at >= ? AND arp.updated_at < ? AND arp.progress >= 0.5 AND a.deleted = 0',
			[userId, from, to],
		),
		query(
			'SELECT t.tag_name, COUNT(*) AS c FROM user_reading_history rh JOIN novel_tag nt ON nt.novel_id = rh.novel_id JOIN tags t ON t.tag_id = nt.tag_id AND t.is_deleted = 0 WHERE rh.user_id = ? AND rh.updated_at >= ? AND rh.updated_at < ? GROUP BY t.tag_id, t.tag_name ORDER BY c DESC LIMIT 1',
			[userId, from, to],
		),
		query(
			'SELECT n.novel_id, n.`name`, n.picUrl, u.`name` AS author_name, COALESCE(SUM(arp.duration_sec), 0) AS s, COUNT(*) AS c FROM article_reading_progress arp JOIN articles a ON a.article_id = arp.article_id JOIN novels n ON n.novel_id = a.novel_id LEFT JOIN users u ON u.user_id = n.author_id WHERE arp.user_id = ? AND arp.updated_at >= ? AND arp.updated_at < ? AND n.deleted = 0 GROUP BY n.novel_id, n.`name`, n.picUrl, u.`name` ORDER BY s DESC LIMIT 1',
			[userId, from, to],
		),
		query(
			'SELECT COUNT(DISTINCT DATE(updated_at)) AS c FROM article_reading_progress WHERE user_id = ? AND updated_at >= ? AND updated_at < ? AND HOUR(updated_at) BETWEEN 0 AND 5',
			[userId, from, to],
		),
		query(
			"SELECT DATE_FORMAT(arp.updated_at, '%Y-%m-%d') AS d, HOUR(arp.updated_at) AS h, n.`name` AS book_name FROM article_reading_progress arp JOIN articles a ON a.article_id = arp.article_id JOIN novels n ON n.novel_id = a.novel_id WHERE arp.user_id = ? AND arp.updated_at >= ? AND arp.updated_at < ? AND HOUR(arp.updated_at) BETWEEN 0 AND 5 ORDER BY arp.updated_at DESC LIMIT 1",
			[userId, from, to],
		),
		query(
			'SELECT MONTH(date_key) AS m, COALESCE(SUM(read_seconds), 0) AS s FROM user_metric_daily WHERE user_id = ? AND date_key >= ? AND date_key <= ? GROUP BY MONTH(date_key)',
			[userId, fromDate, toDate],
		),
	]);
	const metricSeconds = Number(metric[0].s || 0);
	const chapterSeconds = Number(chapters[0].s || 0);
	const monthlySeconds = new Array(12).fill(0);
	for (const row of monthly) monthlySeconds[Number(row.m) - 1] = Number(row.s || 0);
	const top = topBook[0];
	const late = lateLatest[0];
	return {
		books_touched: Number(books[0].c || 0),
		chapters_read: Number(chapters[0].c || 0),
		reading_seconds: metricSeconds > 0 ? metricSeconds : chapterSeconds,
		words_read: Number(words[0].w || 0),
		favorite_genre: genre[0] ? genre[0].tag_name : null,
		top_book: top && Number(top.s) > 0 ? {
			novel_id: Number(top.novel_id),
			name: top.name,
			pic_url: top.picUrl || '',
			author_name: top.author_name || '',
			reading_seconds: Number(top.s),
			chapters_read: Number(top.c),
		} : null,
		late_night: {
			count: Number(lateCount[0].c || 0),
			latest: late ? {
				date: late.d,
				hour: Number(late.h),
				book_name: late.book_name || '',
			} : null,
		},
		monthly_seconds: monthlySeconds,
	};
}

async function buildWriting(userId, from, to, fromDate, toDate) {
	const [daily, published, created, topNovel] = await Promise.all([
		query(
			"SELECT DATE_FORMAT(activity_date, '%Y-%m-%d') AS d, COALESCE(SUM(active_seconds), 0) AS s, COALESCE(SUM(written_chars), 0) AS c FROM novel_writing_activity_daily WHERE user_id = ? AND activity_date >= ? AND activity_date <= ? GROUP BY activity_date ORDER BY activity_date ASC",
			[userId, fromDate, toDate],
		),
		query(
			"SELECT COUNT(*) AS c FROM articles a JOIN novels n ON n.novel_id = a.novel_id WHERE n.author_id = ? AND a.is_draft = 0 AND a.deleted = 0 AND n.deleted = 0 AND a.article_type NOT IN ('spliter', 'worldVocabulary', 'worldOutline') AND a.update_time >= ? AND a.update_time < ?",
			[userId, from, to],
		),
		query(
			'SELECT COUNT(*) AS c FROM novels WHERE author_id = ? AND deleted = 0 AND create_time >= ? AND create_time < ?',
			[userId, from, to],
		),
		query(
			'SELECT n.novel_id, n.`name`, COALESCE(SUM(d.written_chars), 0) AS c FROM novel_writing_activity_daily d JOIN novels n ON n.novel_id = d.novel_id WHERE d.user_id = ? AND d.activity_date >= ? AND d.activity_date <= ? AND n.deleted = 0 GROUP BY n.novel_id, n.`name` ORDER BY c DESC LIMIT 1',
			[userId, fromDate, toDate],
		),
	]);
	const calendar = daily.map(row => ({
		date: row.d,
		chars: Number(row.c || 0),
		seconds: Number(row.s || 0),
		level: activityLevel(row.s, row.c) + 1,
	}));
	const monthlyChars = new Array(12).fill(0);
	let totalChars = 0, totalSeconds = 0, bestDay = null;
	for (const day of calendar) {
		totalChars += day.chars;
		totalSeconds += day.seconds;
		monthlyChars[Number(day.date.slice(5, 7)) - 1] += day.chars;
		if (!bestDay || day.chars > bestDay.chars) bestDay = { date: day.date, chars: day.chars };
	}
	const top = topNovel[0];
	return {
		active_days: calendar.length,
		total_chars: totalChars,
		total_seconds: totalSeconds,
		longest_streak: longestStreak(calendar.map(d => d.date)),
		best_day: bestDay && bestDay.chars > 0 ? bestDay : null,
		chapters_published: Number(published[0].c || 0),
		novels_created: Number(created[0].c || 0),
		calendar,
		monthly_chars: monthlyChars,
		top_novel: top && Number(top.c) > 0 ? { novel_id: Number(top.novel_id), name: top.name, chars: Number(top.c) } : null,
	};
}

async function buildCommunity(userId, from, to, fromDate, toDate) {
	const [comments, novelLikes, postLikes, commentLikes, praise, given, followers, posts] = await Promise.all([
		query(
			'SELECT (SELECT COUNT(*) FROM novel_comments WHERE user_id = ? AND deleted = 0 AND comment_time >= ? AND comment_time < ?) + (SELECT COUNT(*) FROM comm_comments WHERE user_id = ? AND status = 1 AND create_time >= ? AND create_time < ?) AS c',
			[userId, from, to, userId, from, to],
		),
		query(
			'SELECT COUNT(*) AS c FROM novel_nice nn JOIN novels n ON n.novel_id = nn.novel_id WHERE n.author_id = ? AND nn.`date` >= ? AND nn.`date` <= ?',
			[userId, fromDate, toDate],
		),
		query(
			"SELECT COUNT(*) AS c FROM comm_likes l JOIN comm_posts p ON p.post_id = l.target_id WHERE l.target_type = '1' AND p.user_id = ? AND l.create_time >= ? AND l.create_time < ?",
			[userId, from, to],
		),
		query(
			"SELECT COUNT(*) AS c FROM comm_likes l JOIN comm_comments cc ON cc.comment_id = l.target_id WHERE l.target_type = '2' AND cc.user_id = ? AND l.create_time >= ? AND l.create_time < ?",
			[userId, from, to],
		),
		query(
			'SELECT COUNT(*) AS c FROM novel_comments_praise p JOIN novel_comments c ON c.essay_comment_id = p.novel_comment_id WHERE p.type = 0 AND c.user_id = ? AND c.deleted = 0 AND c.comment_time >= ? AND c.comment_time < ?',
			[userId, from, to],
		),
		query(
			'SELECT (SELECT COUNT(*) FROM comm_likes WHERE user_id = ? AND create_time >= ? AND create_time < ?) + (SELECT COUNT(*) FROM novel_nice WHERE user_id = ? AND `date` >= ? AND `date` <= ?) AS c',
			[userId, from, to, userId, fromDate, toDate],
		),
		query('SELECT COUNT(*) AS c FROM user_follow WHERE follow_id = ?', [userId]),
		query(
			'SELECT COUNT(*) AS c FROM comm_posts WHERE user_id = ? AND status = 1 AND create_time >= ? AND create_time < ?',
			[userId, from, to],
		),
	]);
	return {
		comments_made: Number(comments[0].c || 0),
		likes_received: Number(novelLikes[0].c || 0) + Number(postLikes[0].c || 0) + Number(commentLikes[0].c || 0) + Number(praise[0].c || 0),
		likes_given: Number(given[0].c || 0),
		followers: Number(followers[0].c || 0),
		posts_made: Number(posts[0].c || 0),
	};
}

async function buildForest(userId, from, to) {
	const [orbs, harvests, redstone, bank] = await Promise.all([
		query(
			"SELECT COALESCE(SUM(reward), 0) AS e FROM tree_exp_orbs WHERE user_id = ? AND status = 'collected' AND collected_at >= ? AND collected_at < ?",
			[userId, from, to],
		),
		query(
			'SELECT COUNT(*) AS c FROM treeplant WHERE user_id = ? AND is_gotten = 1 AND plant_time >= ? AND plant_time < ?',
			[userId, from, to],
		),
		query(
			'SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) AS earned, COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0) AS spent FROM redstone_transactions WHERE user_id = ? AND created_at >= ? AND created_at < ?',
			[userId, from, to],
		),
		query('SELECT redstone FROM user_bank WHERE user_id = ?', [userId]),
	]);
	return {
		tree_exp: Number(orbs[0].e || 0),
		harvest_count: Number(harvests[0].c || 0),
		redstone_earned: Number(redstone[0].earned || 0),
		redstone_spent: Number(redstone[0].spent || 0),
		redstone_balance: bank[0] ? Number(bank[0].redstone || 0) : 0,
	};
}

const EMPTY_READING = { books_touched: 0, chapters_read: 0, reading_seconds: 0, words_read: 0, favorite_genre: null, top_book: null, late_night: { count: 0, latest: null }, monthly_seconds: new Array(12).fill(0) };
const EMPTY_WRITING = { active_days: 0, total_chars: 0, total_seconds: 0, longest_streak: 0, best_day: null, chapters_published: 0, novels_created: 0, calendar: [], monthly_chars: new Array(12).fill(0), top_novel: null };
const EMPTY_COMMUNITY = { comments_made: 0, likes_received: 0, likes_given: 0, followers: 0, posts_made: 0 };
const EMPTY_FOREST = { tree_exp: 0, harvest_count: 0, redstone_earned: 0, redstone_spent: 0, redstone_balance: 0 };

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