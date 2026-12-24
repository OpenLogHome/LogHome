<template>
<div class="report-root">
	<canvas ref="ambient" class="ambient"></canvas>

	<header class="topbar">
		<div class="brand">
			<span class="brand-ring" aria-hidden="true"></span>
			<span class="brand-text">{{ $t('report.brand') }}</span>
			<span class="brand-year">{{ year }}</span>
		</div>
		<button class="sound-btn" :class="{ off: !soundOn }" @click="toggleSound"
			:aria-label="soundOn ? $t('report.mute') : $t('report.unmute')" :title="soundOn ? $t('report.mute') : $t('report.unmute')">
			<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
				<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/>
				<g v-if="soundOn" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round">
					<path d="M16 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>
				</g>
				<g v-else stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
					<path d="M16 9l5 6M21 9l-5 6"/>
				</g>
			</svg>
		</button>
	</header>

	<div class="pages" :style="{ transform: 'translateY(' + (-index * 100) + '%)' }"
		@touchstart="onTouchStart" @touchend="onTouchEnd" @wheel="onWheel">

		<section v-for="(page, i) in pages" :key="page.id"
			class="page" :class="['pg-' + page.kind, { active: i === index }]">

			<!-- 封面 -->
			<div v-if="page.kind === 'cover'" class="page-inner cover-inner">
				<svg class="cover-rings" viewBox="0 0 400 400" aria-hidden="true">
					<circle v-for="n in 7" :key="n" cx="200" cy="200" :r="40 + n * 24"
						fill="none" :stroke="n % 2 ? 'rgba(245,166,35,0.4)' : 'rgba(159,211,86,0.22)'"
						:stroke-width="n === 3 ? 2.5 : 1.2"
						:stroke-dasharray="2 * Math.PI * (40 + n * 24)"
						:stroke-dashoffset="2 * Math.PI * (40 + n * 24)"
						:style="{ animation: 'ringDraw 2.4s ' + (n * 0.22) + 's cubic-bezier(0.22,1,0.36,1) forwards' }"/>
				</svg>
				<div class="cover-year rise">{{ year }}</div>
				<h1 class="cover-title rise">{{ $t('report.title') }}</h1>
				<p class="cover-sub rise">{{ $t('report.coverSub') }}</p>
				<div class="cover-user rise">
					<img v-if="userAvatar" class="cover-avatar" :src="userAvatar" alt="" referrerpolicy="no-referrer" @error="avatarBroken = true">
					<span v-else class="cover-avatar fallback">{{ userInitial }}</span>
					<span class="cover-name">{{ userName }}</span>
				</div>
				<button class="cta rise" @click="start">{{ $t('report.open') }}</button>
				<p class="cover-note rise">{{ $t('report.coverNote') }}</p>
				<p class="cover-credit rise">{{ $t('report.bgmCredit') }}</p>
			</div>

			<!-- 相遇 -->
			<div v-else-if="page.kind === 'journey'" class="page-inner">
				<p class="kicker rise">{{ $t('report.journeyKicker') }}</p>
				<template v-if="userRegisterDate">
					<p class="lead rise">{{ $t('report.journeySince', { date: fmtDate(userRegisterDate) }) }}</p>
					<div class="big-num rise"><span class="num">{{ display.days_registered || 0 }}</span><span class="unit">{{ $t('report.dayUnit') }}</span></div>
					<p class="body-line rise">{{ $t('report.journeyDays') }}</p>
					<p class="ring-line rise">{{ $t('report.journeyRings', { n: yearsWithUs }) }}</p>
				</template>
				<template v-else>
					<p class="lead rise">{{ $t('report.journeyUnknown') }}</p>
					<p class="body-line rise">{{ $t('report.journeyUnknownSub') }}</p>
				</template>
			</div>

			<!-- 阅读 -->
			<div v-else-if="page.kind === 'reading'" class="page-inner">
				<p class="kicker rise">{{ $t('report.readingKicker') }}</p>
				<h2 class="page-title rise">{{ $t('report.readingTitle') }}</h2>
				<div class="stat-hero rise">
					<span class="num">{{ display.books_touched || 0 }}</span>
					<span class="unit">{{ $t('report.bookUnit') }}</span>
				</div>
				<p class="body-line rise">{{ $t('report.readingBooks') }}</p>
				<div class="stat-row rise">
					<div class="stat-cell">
						<span class="stat-value">{{ fmtDuration(r.reading_seconds) }}</span>
						<span class="stat-label">{{ $t('report.readingTime') }}</span>
					</div>
					<div class="stat-cell">
						<span class="stat-value"><span class="num-sm">{{ display.chapters_read || 0 }}</span></span>
						<span class="stat-label">{{ $t('report.chaptersRead') }}</span>
					</div>
				</div>
				<div v-if="r.favorite_genre" class="genre-chip rise">
					{{ $t('report.favoriteGenre', { genre: genreName(r.favorite_genre) }) }}
				</div>
				<p v-if="r.words_read > 0" class="foot-line rise">{{ $t('report.wordsRead', { n: fmtChars(r.words_read) }) }}</p>
			</div>

			<!-- 最读 -->
			<div v-else-if="page.kind === 'topbook'" class="page-inner">
				<p class="kicker rise">{{ $t('report.topbookKicker') }}</p>
				<div class="book-stage rise">
					<div class="book-glow" aria-hidden="true"></div>
					<img v-if="r.top_book.pic_url && !topBookCoverBroken" class="book-cover" :src="proxyAvatar(r.top_book.pic_url)" alt=""
						referrerpolicy="no-referrer" @error="topBookCoverBroken = true">
					<div v-else class="book-cover book-spine"><span>{{ (r.top_book.name || '?').slice(0, 1) }}</span></div>
				</div>
				<h2 class="book-name rise">《{{ r.top_book.name }}》</h2>
				<p class="book-author rise">{{ r.top_book.author_name }}</p>
				<p class="lead rise">{{ $t('report.topbookStay', { time: fmtDuration(r.top_book.reading_seconds) }) }}</p>
				<p class="foot-line rise">{{ $t('report.topbookChapters', { n: r.top_book.chapters_read }) }}</p>
			</div>

			<!-- 深夜 -->
			<div v-else-if="page.kind === 'latenight'" class="page-inner">
				<div class="moon rise" aria-hidden="true"></div>
				<p class="kicker rise">{{ $t('report.latenightKicker') }}</p>
				<template v-if="r.late_night.latest">
					<p class="night-date rise">{{ fmtMonthDay(r.late_night.latest.date) }} · {{ fmtHour(r.late_night.latest.hour) }}</p>
					<p class="lead rise">{{ $t('report.latenightScene', { book: r.late_night.latest.book_name || $t('report.unknownBook') }) }}</p>
				</template>
				<div class="big-num rise"><span class="num">{{ display.late_night_count || 0 }}</span><span class="unit">{{ $t('report.nightUnit') }}</span></div>
				<p class="body-line rise">{{ $t('report.latenightCount') }}</p>
			</div>

			<!-- 写作 -->
			<div v-else-if="page.kind === 'writing'" class="page-inner">
				<p class="kicker rise">{{ $t('report.writingKicker') }}</p>
				<h2 class="page-title rise">{{ $t('report.writingTitle') }}</h2>
				<div class="stat-hero rise">
					<span class="num">{{ fmtChars(display.total_chars || 0) }}</span>
					<span class="unit">{{ $t('report.charUnit') }}</span>
				</div>
				<p class="body-line rise">{{ $t('report.writingChars') }}</p>
				<div class="stat-row rise">
					<div class="stat-cell">
						<span class="stat-value"><span class="num-sm">{{ display.active_days || 0 }}</span></span>
						<span class="stat-label">{{ $t('report.writingDays') }}</span>
					</div>
					<div class="stat-cell">
						<span class="stat-value"><span class="num-sm">{{ display.longest_streak || 0 }}</span></span>
						<span class="stat-label">{{ $t('report.longestStreak') }}</span>
					</div>
				</div>
				<p v-if="w.best_day" class="foot-line rise">{{ $t('report.bestDay', { date: fmtMonthDay(w.best_day.date), n: fmtChars(w.best_day.chars) }) }}</p>
				<p v-if="w.chapters_published > 0 || w.novels_created > 0" class="foot-line rise">
					{{ $t('report.published', { chapters: w.chapters_published, novels: w.novels_created }) }}
				</p>
			</div>

			<!-- 创作日历 -->
			<div v-else-if="page.kind === 'calendar'" class="page-inner wide">
				<p class="kicker rise">{{ $t('report.calendarKicker') }}</p>
				<h2 class="page-title rise">{{ $t('report.calendarTitle') }}</h2>
				<div class="heat-wrap rise">
					<div class="heat-months"><span v-for="m in 12" :key="m">{{ m }}</span></div>
					<div class="heat">
						<div v-for="(cell, ci) in heatCells" :key="ci" class="heat-cell" :class="'lv' + cell.level"
							:title="cell.date ? cell.date + ' · ' + cell.chars + $t('report.charSuffix') : ''"></div>
					</div>
					<div class="heat-legend">
						<span>{{ $t('report.less') }}</span>
						<i class="heat-cell lv0"></i><i class="heat-cell lv1"></i><i class="heat-cell lv2"></i><i class="heat-cell lv3"></i><i class="heat-cell lv4"></i>
						<span>{{ $t('report.more') }}</span>
					</div>
				</div>
				<div class="month-bars rise">
					<div v-for="(v, mi) in w.monthly_chars" :key="mi" class="mbar-col" :class="{ peak: v === peakMonthChars && v > 0 }">
						<div class="mbar" :style="{ height: barHeight(v) }"></div>
						<span class="mbar-label">{{ mi + 1 }}</span>
					</div>
				</div>
				<p v-if="peakMonthChars > 0" class="foot-line rise">{{ $t('report.peakMonth', { m: peakMonth + 1, n: fmtChars(peakMonthChars) }) }}</p>
				<p v-if="w.top_novel" class="foot-line rise">{{ $t('report.topNovel', { name: w.top_novel.name, n: fmtChars(w.top_novel.chars) }) }}</p>
			</div>

			<!-- 社区 -->
			<div v-else-if="page.kind === 'community'" class="page-inner">
				<p class="kicker rise">{{ $t('report.communityKicker') }}</p>
				<h2 class="page-title rise">{{ $t('report.communityTitle') }}</h2>
				<div class="tile-grid rise">
					<div class="tile"><span class="tile-num">{{ display.comments_made || 0 }}</span><span class="tile-label">{{ $t('report.commentsMade') }}</span></div>
					<div class="tile warm"><span class="tile-num">{{ display.likes_received || 0 }}</span><span class="tile-label">{{ $t('report.likesReceived') }}</span></div>
					<div class="tile"><span class="tile-num">{{ display.followers || 0 }}</span><span class="tile-label">{{ $t('report.newFollowers') }}</span></div>
					<div class="tile"><span class="tile-num">{{ display.posts_made || 0 }}</span><span class="tile-label">{{ $t('report.postsMade') }}</span></div>
				</div>
				<p class="lead rise">{{ $t('report.communityEcho') }}</p>
			</div>

			<!-- 森林与红石 -->
			<div v-else-if="page.kind === 'forest'" class="page-inner">
				<p class="kicker rise">{{ $t('report.forestKicker') }}</p>
				<h2 class="page-title rise">{{ $t('report.forestTitle') }}</h2>
				<div class="stat-hero rise">
					<span class="num">{{ display.tree_exp || 0 }}</span>
					<span class="unit">{{ $t('report.expUnit') }}</span>
				</div>
				<p class="body-line rise">{{ $t('report.treeExp') }}</p>
				<div class="stat-row rise">
					<div class="stat-cell" v-if="f.harvest_count > 0">
						<span class="stat-value"><span class="num-sm">{{ display.harvest_count || 0 }}</span></span>
						<span class="stat-label">{{ $t('report.harvests') }}</span>
					</div>
					<div class="stat-cell" v-if="f.redstone_earned > 0">
						<span class="stat-value red">{{ fmtNum(f.redstone_earned) }}</span>
						<span class="stat-label">{{ $t('report.redstoneEarned') }}</span>
					</div>
					<div class="stat-cell" v-if="f.redstone_spent > 0">
						<span class="stat-value red">{{ fmtNum(f.redstone_spent) }}</span>
						<span class="stat-label">{{ $t('report.redstoneSpent') }}</span>
					</div>
				</div>
				<p class="foot-line rise">{{ $t('report.forestLine') }}</p>
			</div>

			<!-- 总结 -->
			<div v-else-if="page.kind === 'summary'" class="page-inner">
				<div class="seal rise" aria-hidden="true">
					<svg viewBox="0 0 120 120">
						<circle cx="60" cy="60" r="54" fill="none" stroke="rgba(245,166,35,0.65)" stroke-width="2"/>
						<circle cx="60" cy="60" r="46" fill="none" stroke="rgba(245,166,35,0.3)" stroke-width="1"/>
						<circle cx="60" cy="60" r="38" fill="none" stroke="rgba(159,211,86,0.25)" stroke-width="1"/>
					</svg>
					<span class="seal-year">{{ year }}</span>
				</div>
				<p class="kicker rise">{{ $t('report.summaryKicker', { name: userName }) }}</p>
				<h2 class="persona-title rise">{{ $t('persona.' + persona.key + '.title') }}</h2>
				<p class="persona-sub rise">{{ $t('persona.' + persona.key + '.subtitle') }}</p>
				<div class="summary-grid rise">
					<div class="sum-cell"><span class="sum-value">{{ fmtDuration(r.reading_seconds) }}</span><span class="sum-label">{{ $t('report.readingTime') }}</span></div>
					<div class="sum-cell"><span class="sum-value">{{ r.books_touched }}</span><span class="sum-label">{{ $t('report.booksShort') }}</span></div>
					<div class="sum-cell"><span class="sum-value">{{ fmtChars(w.total_chars) }}</span><span class="sum-label">{{ $t('report.charsShort') }}</span></div>
					<div class="sum-cell"><span class="sum-value">{{ w.active_days }}</span><span class="sum-label">{{ $t('report.daysShort') }}</span></div>
					<div class="sum-cell"><span class="sum-value">{{ c.likes_received }}</span><span class="sum-label">{{ $t('report.likesShort') }}</span></div>
					<div class="sum-cell"><span class="sum-value">{{ c.followers }}</span><span class="sum-label">{{ $t('report.followersShort') }}</span></div>
				</div>
				<div class="summary-actions rise">
					<button class="cta" :disabled="shareBusy" @click="makeCard">{{ shareBusy ? $t('report.cardBusy') : $t('report.makeCard') }}</button>
					<button class="cta ghost" @click="replay">{{ $t('report.replay') }}</button>
				</div>
				<p class="data-note rise">{{ $t('report.dataNote', { date: fmtDate((report.generated_at || '').slice(0, 10)) }) }}</p>
			</div>
		</section>
	</div>

	<nav class="dots" :aria-label="$t('report.pagesLabel')">
		<button v-for="(page, i) in pages" :key="page.id" class="dot" :class="{ on: i === index }"
			@click="go(i)" :aria-label="(i + 1) + ' / ' + pages.length"></button>
	</nav>
	<div class="page-num" v-if="started">{{ String(index + 1).padStart(2, '0') }} / {{ String(pages.length).padStart(2, '0') }}</div>
	<div class="swipe-hint" v-if="started && index < pages.length - 1" aria-hidden="true"><i></i><i></i></div>

	<div class="share-overlay" v-if="shareCard" @click.self="shareCard = null">
		<div class="share-panel">
			<img class="share-img" :src="shareCard" :alt="$t('report.cardAlt')">
			<div class="share-actions">
				<a class="cta" :href="shareCard" :download="'loghome-annual-report-' + year + '.png'">{{ $t('report.saveCard') }}</a>
				<button class="cta ghost" @click="shareCard = null">{{ $t('common.close') }}</button>
			</div>
			<p class="share-tip">{{ $t('report.shareTip') }}</p>
		</div>
	</div>
</div>
</template>

<script>
const ACCENTS = {
	cover: [245, 166, 35], journey: [159, 211, 86], reading: [96, 190, 220],
	topbook: [200, 150, 255], latenight: [130, 160, 255], writing: [245, 166, 35],
	calendar: [159, 211, 86], community: [240, 130, 150], forest: [140, 220, 120], summary: [250, 200, 90],
};
const GENRE_ZH = { fantasy: '玄幻', romance: '言情', urban: '都市', scifi: '科幻', history: '历史', game: '游戏', sports: '体育', light: '轻小说', manga: '漫画', other: '其他' };
const GENRE_EN = { fantasy: 'Fantasy', romance: 'Romance', urban: 'Urban', scifi: 'Sci-Fi', history: 'History', game: 'Gaming', sports: 'Sports', light: 'Light Novel', manga: 'Manga', other: 'Other' };

export default {
	name: 'AnnualReport',
	data() {
		return {
			index: 0, started: false, soundOn: true, paused: false,
			display: {}, shareCard: null, shareBusy: false,
			avatarBroken: false, topBookCoverBroken: false,
			touchY: null, touchInner: null, wheelLock: 0, tweens: [], particles: [],
			raf: 0, audio: null, accent: [245, 166, 35], shooting: null, lastShoot: 0,
		};
	},
	computed: {
		report() { return this.$root.report || {}; },
		year() { return this.$root.year || new Date().getFullYear(); },
		userName() { return this.report.user && this.report.user.name ? this.report.user.name : this.$root.userName; },
		userAvatar() { return !this.avatarBroken && this.report.user && this.report.user.avatar_url ? this.proxyAvatar(this.report.user.avatar_url) : ''; },
		userInitial() { return (this.userName || '木').slice(0, 1); },
		userRegisterDate() { return this.report.user && this.report.user.register_date ? this.report.user.register_date : ''; },
		yearsWithUs() { return Math.max(1, this.report.user && this.report.user.years_with_us ? this.report.user.years_with_us : 1); },
		r() { return Object.assign({ books_touched: 0, chapters_read: 0, reading_seconds: 0, words_read: 0, favorite_genre: null, top_book: null, late_night: { count: 0, latest: null }, monthly_seconds: [] }, this.report.reading || {}); },
		w() { return Object.assign({ active_days: 0, total_chars: 0, total_seconds: 0, longest_streak: 0, best_day: null, chapters_published: 0, novels_created: 0, calendar: [], monthly_chars: new Array(12).fill(0), top_novel: null }, this.report.writing || {}); },
		c() { return Object.assign({ comments_made: 0, likes_received: 0, likes_given: 0, followers: 0, posts_made: 0 }, this.report.community || {}); },
		f() { return Object.assign({ tree_exp: 0, harvest_count: 0, redstone_earned: 0, redstone_spent: 0, redstone_balance: 0 }, this.report.forest || {}); },
		pages() {
			const list = [{ id: 'cover', kind: 'cover' }, { id: 'journey', kind: 'journey' }];
			if (this.r.books_touched > 0 || this.r.chapters_read > 0 || this.r.reading_seconds > 0) list.push({ id: 'reading', kind: 'reading' });
			if (this.r.top_book && this.r.top_book.name) list.push({ id: 'topbook', kind: 'topbook' });
			if (this.r.late_night && this.r.late_night.count > 0) list.push({ id: 'latenight', kind: 'latenight' });
			if (this.w.active_days > 0 || this.w.total_chars > 0 || this.w.chapters_published > 0) list.push({ id: 'writing', kind: 'writing' });
			if (this.w.calendar && this.w.calendar.length > 0) list.push({ id: 'calendar', kind: 'calendar' });
			if (this.c.comments_made > 0 || this.c.likes_received > 0 || this.c.followers > 0 || this.c.posts_made > 0) list.push({ id: 'community', kind: 'community' });
			if (this.f.tree_exp > 0 || this.f.harvest_count > 0 || this.f.redstone_earned > 0 || this.f.redstone_spent > 0) list.push({ id: 'forest', kind: 'forest' });
			list.push({ id: 'summary', kind: 'summary' });
			return list;
		},
		persona() {
			const w = this.w, r = this.r, c = this.c, f = this.f;
			if (w.total_chars >= 100000 && r.late_night && r.late_night.count >= 3) return { key: 'nightWeaver' };
			if (w.active_days >= 120) return { key: 'ringKeeper' };
			if (w.total_chars >= 30000) return { key: 'wordSmith' };
			if (r.reading_seconds >= 36000 && r.books_touched >= 8) return { key: 'lightReader' };
			if (c.likes_received >= 30) return { key: 'warmEcho' };
			if ((f.tree_exp > 0 || f.harvest_count > 0) && f.redstone_earned > 0) return { key: 'forestRich' };
			if (r.books_touched > 0 || w.active_days > 0 || c.comments_made > 0) return { key: 'companion' };
			return { key: 'newSeed' };
		},
		heatCells() {
			const map = {};
			for (const d of this.w.calendar || []) map[d.date] = d;
			const cells = [];
			const start = new Date(this.year, 0, 1);
			const lead = (start.getDay() + 6) % 7;
			for (let i = 0; i < lead; i++) cells.push({ level: -1, date: '', chars: 0 });
			const cursor = new Date(start);
			while (cursor.getFullYear() === this.year) {
				const key = cursor.getFullYear() + '-' + String(cursor.getMonth() + 1).padStart(2, '0') + '-' + String(cursor.getDate()).padStart(2, '0');
				const hit = map[key];
				cells.push({ level: hit ? Math.max(1, Math.min(4, hit.level || 1)) : 0, date: key, chars: hit ? hit.chars : 0 });
				cursor.setDate(cursor.getDate() + 1);
			}
			while (cells.length % 7 !== 0) cells.push({ level: -1, date: '', chars: 0 });
			return cells;
		},
		peakMonthChars() { return Math.max(0, ...(this.w.monthly_chars || [])); },
		peakMonth() { return (this.w.monthly_chars || []).indexOf(this.peakMonthChars); },
	},
	watch: {
		index(i) { this.playPage(i); },
	},
	mounted() {
		this.initCanvas();
		this.playPage(0);
		window.addEventListener('resize', this.onResize);
		window.addEventListener('keydown', this.onKey);
		this.loop = this.loop.bind(this);
		this.raf = requestAnimationFrame(this.loop);
	},
	beforeDestroy() {
		cancelAnimationFrame(this.raf);
		window.removeEventListener('resize', this.onResize);
		window.removeEventListener('keydown', this.onKey);
		if (this.audio) { try { if (this.audio.bgm) { this.audio.bgm.pause(); this.audio.bgm.removeAttribute('src'); this.audio.bgm.load(); } this.audio.ctx.close(); } catch (e) {} this.audio = null; }
	},
	methods: {
		/* ---------- 导航 ---------- */
		start() {
			this.started = true;
			this.initAudio();
			this.go(1);
		},
		go(i) {
			if (!this.started && i > 0) return;
			const next = Math.max(0, Math.min(this.pages.length - 1, i));
			if (next === this.index) return;
			this.index = next;
			this.ensureBgm();
			this.whoosh();
			this.chime(next);
			if (this.pages[next].kind === 'summary') this.stamp();
		},
		next() { this.go(this.index + 1); },
		prev() { this.go(this.index - 1); },
		replay() { this.go(0); },
		activeInner() {
			const el = this.$el.querySelector('.page.active .page-inner');
			return el || null;
		},
		innerScrollable(inner) {
			return !!inner && inner.scrollHeight > inner.clientHeight + 4;
		},
		onTouchStart(e) {
			this.touchY = e.changedTouches[0].clientY;
			this.touchInner = this.activeInner();
		},
		onTouchEnd(e) {
			if (this.touchY == null) return;
			const dy = this.touchY - e.changedTouches[0].clientY;
			const inner = this.touchInner;
			this.touchY = null; this.touchInner = null;
			if (this.innerScrollable(inner)) {
				const max = inner.scrollHeight - inner.clientHeight;
				if (dy > 0 && inner.scrollTop < max - 4) return;
				if (dy < 0 && inner.scrollTop > 4) return;
			}
			if (dy > 60) this.next(); else if (dy < -60) this.prev();
		},
		onWheel(e) {
			const inner = this.activeInner();
			if (this.innerScrollable(inner)) {
				const max = inner.scrollHeight - inner.clientHeight;
				if (e.deltaY > 0 && inner.scrollTop < max - 4) return;
				if (e.deltaY < 0 && inner.scrollTop > 4) return;
			}
			const now = Date.now();
			if (now - this.wheelLock < 650) { e.preventDefault(); return; }
			if (Math.abs(e.deltaY) < 20) return;
			e.preventDefault();
			this.wheelLock = now;
			if (e.deltaY > 0) this.next(); else this.prev();
		},
		onKey(e) {
			if (this.shareCard) { if (e.key === 'Escape') this.shareCard = null; return; }
			if (['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); this.started ? this.next() : this.start(); }
			else if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); this.prev(); }
		},
		closeOverlay() { if (this.shareCard) { this.shareCard = null; return true; } return false; },
		setPaused(p) {
			this.paused = p;
			if (p) {
				cancelAnimationFrame(this.raf); this.raf = 0;
				if (this.audio) {
					if (this.audio.ctx.state === 'running') this.audio.ctx.suspend();
					if (this.audio.bgm && !this.audio.bgm.paused) this.audio.bgm.pause();
				}
			} else {
				if (!this.raf) this.raf = requestAnimationFrame(this.loop);
				if (this.audio && this.started) {
					if (this.audio.ctx.state === 'suspended') this.audio.ctx.resume();
					if (this.audio.usingBgm && this.audio.bgm && this.audio.bgm.paused) this.audio.bgm.play().catch(() => {});
				}
			}
		},
		/* ---------- 数字滚动 ---------- */
		playPage(i) {
			const page = this.pages[i];
			if (!page) return;
			this.accent = ACCENTS[page.kind] || ACCENTS.cover;
			const specs = {
				journey: [['days_registered', this.report.user && this.report.user.days_registered ? this.report.user.days_registered : 0]],
				reading: [['books_touched', this.r.books_touched], ['chapters_read', this.r.chapters_read]],
				latenight: [['late_night_count', this.r.late_night.count]],
				writing: [['total_chars', this.w.total_chars], ['active_days', this.w.active_days], ['longest_streak', this.w.longest_streak]],
				community: [['comments_made', this.c.comments_made], ['likes_received', this.c.likes_received], ['followers', this.c.followers], ['posts_made', this.c.posts_made]],
				forest: [['tree_exp', this.f.tree_exp], ['harvest_count', this.f.harvest_count]],
			}[page.kind] || [];
			const now = performance.now();
			for (const [key, to] of specs) {
				this.$set(this.display, key, 0);
				this.tweens = this.tweens.filter(t => t.key !== key);
				if (to > 0) this.tweens.push({ key, from: 0, to, start: now + 250, dur: 1300 });
				else this.$set(this.display, key, 0);
			}
		},
		/* ---------- 画布氛围 ---------- */
		initCanvas() {
			const canvas = this.$refs.ambient;
			this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
			this.sizeCanvas();
			this.particles = [];
			const count = 52;
			for (let i = 0; i < count; i++) {
				this.particles.push({
					x: Math.random(), y: Math.random(),
					r: 0.8 + Math.random() * 2.2,
					vx: (Math.random() - 0.5) * 0.00016,
					vy: -0.00004 - Math.random() * 0.00012,
					phase: Math.random() * Math.PI * 2,
					pulse: 0.4 + Math.random() * 0.6,
					tint: Math.random(),
				});
			}
			const sprite = document.createElement('canvas');
			sprite.width = sprite.height = 48;
			const sctx = sprite.getContext('2d');
			const grad = sctx.createRadialGradient(24, 24, 0, 24, 24, 24);
			grad.addColorStop(0, 'rgba(255,255,255,1)');
			grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
			grad.addColorStop(1, 'rgba(255,255,255,0)');
			sctx.fillStyle = grad;
			sctx.fillRect(0, 0, 48, 48);
			this.sprite = sprite;
		},
		sizeCanvas() {
			const canvas = this.$refs.ambient;
			if (!canvas) return;
			const root = this.$el;
			this.cw = root.clientWidth; this.ch = root.clientHeight;
			canvas.width = Math.round(this.cw * this.dpr);
			canvas.height = Math.round(this.ch * this.dpr);
			canvas.style.width = this.cw + 'px';
			canvas.style.height = this.ch + 'px';
		},
		onResize() { this.sizeCanvas(); },
		loop(t) {
			this.raf = requestAnimationFrame(this.loop);
			const canvas = this.$refs.ambient;
			if (!canvas || !this.cw) return;
			const ctx = canvas.getContext('2d');
			ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
			ctx.clearRect(0, 0, this.cw, this.ch);
			ctx.globalCompositeOperation = 'lighter';
			const [ar, ag, ab] = this.accent;
			for (const p of this.particles) {
				p.x += p.vx + Math.sin(t * 0.0004 + p.phase) * 0.00008;
				p.y += p.vy;
				if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
				if (p.x < -0.05) p.x = 1.05; else if (p.x > 1.05) p.x = -0.05;
				const alpha = (0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.001 * p.pulse + p.phase))) * 0.8;
				const mix = p.tint;
				const rr = Math.round(ar * (1 - mix * 0.4) + 159 * mix * 0.4);
				const gg = Math.round(ag * (1 - mix * 0.2) + 211 * mix * 0.2);
				const bb = Math.round(ab * (1 - mix * 0.5) + 86 * mix * 0.5);
				const size = p.r * 7;
				ctx.globalAlpha = alpha;
				ctx.drawImage(this.sprite, p.x * this.cw - size / 2, p.y * this.ch - size / 2, size, size);
				ctx.globalAlpha = Math.min(1, alpha + 0.25);
				ctx.fillStyle = 'rgb(' + rr + ',' + gg + ',' + bb + ')';
				ctx.fillRect(p.x * this.cw - p.r / 2, p.y * this.ch - p.r / 2, p.r, p.r);
			}
			if (!this.shooting && t - this.lastShoot > 8000 && Math.random() < 0.004) {
				this.shooting = { x: Math.random() * 0.6 + 0.2, y: Math.random() * 0.25, born: t };
				this.lastShoot = t;
			}
			if (this.shooting) {
				const age = (t - this.shooting.born) / 900;
				if (age >= 1) this.shooting = null;
				else {
					const sx = (this.shooting.x + age * 0.22) * this.cw;
					const sy = (this.shooting.y + age * 0.14) * this.ch;
					ctx.globalAlpha = Math.sin(age * Math.PI) * 0.8;
					ctx.strokeStyle = 'rgba(243,233,210,0.9)';
					ctx.lineWidth = 1.4;
					ctx.beginPath();
					ctx.moveTo(sx, sy);
					ctx.lineTo(sx - 34, sy - 21);
					ctx.stroke();
				}
			}
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = 'source-over';
			if (this.tweens.length) {
				const now = performance.now();
				this.tweens = this.tweens.filter(tw => {
					if (now < tw.start) return true;
					const p = Math.min(1, (now - tw.start) / tw.dur);
					const eased = 1 - Math.pow(1 - p, 3);
					this.$set(this.display, tw.key, Math.round(tw.from + (tw.to - tw.from) * eased));
					return p < 1;
				});
			}
		},
		/* ---------- 声音 ---------- */
		initAudio() {
			if (this.audio) return;
			const Ctx = window.AudioContext || window.webkitAudioContext;
			if (!Ctx) return;
			try {
				const ctx = new Ctx();
				const master = ctx.createGain();
				master.gain.value = this.soundOn ? 0.55 : 0;
				master.connect(ctx.destination);
				const len = ctx.sampleRate * 2;
				const buf = ctx.createBuffer(1, len, ctx.sampleRate);
				const d = buf.getChannelData(0);
				let last = 0;
				for (let i = 0; i < len; i++) { const white = Math.random() * 2 - 1; last = (last + 0.02 * white) / 1.02; d[i] = last * 3.5; }
				this.noiseBuf = buf;
				this.audio = { ctx, master, bgm: null, bgmGain: null, usingBgm: false, ambience: false };
				this.startBgm();
			} catch (e) { this.audio = null; }
		},
		startBgm() {
			const a = this.audio;
			if (!a || a.bgm) return;
			const el = new Audio();
			el.loop = true;
			el.preload = 'auto';
			el.src = new URL('bgm.mp3', document.baseURI).href;
			const gain = a.ctx.createGain(); gain.gain.value = 0.18; gain.connect(a.master);
			try { a.ctx.createMediaElementSource(el).connect(gain); } catch (e) {}
			a.bgm = el; a.bgmGain = gain;
			const fallback = () => { if (this.audio === a && !a.usingBgm) this.startAmbience(); };
			el.addEventListener('error', fallback, { once: true });
			el.play().then(() => { a.usingBgm = true; }).catch(fallback);
		},
		startAmbience() {
			const a = this.audio;
			if (!a || a.ambience) return;
			a.ambience = true;
			const { ctx, master } = a;
			const padGain = ctx.createGain(); padGain.gain.value = 0; padGain.connect(master);
			const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 520; filter.Q.value = 0.7; filter.connect(padGain);
			[110, 164.81, 220, 261.63, 329.63].forEach((f, i) => {
				const o = ctx.createOscillator(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = (i - 2) * 4;
				const g = ctx.createGain(); g.gain.value = 0.05 / (i + 1);
				o.connect(g); g.connect(filter); o.start();
			});
			padGain.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 3);
			const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06;
			const lfoG = ctx.createGain(); lfoG.gain.value = 180;
			lfo.connect(lfoG); lfoG.connect(filter.frequency); lfo.start();
			const noise = ctx.createBufferSource(); noise.buffer = this.noiseBuf; noise.loop = true;
			const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 420; nf.Q.value = 0.4;
			const ng = ctx.createGain(); ng.gain.value = 0.05;
			noise.connect(nf); nf.connect(ng); ng.connect(master); noise.start();
		},
		toggleSound() {
			this.soundOn = !this.soundOn;
			if (this.soundOn && !this.audio && this.started) this.initAudio();
			if (this.audio) {
				const { ctx, master } = this.audio;
				master.gain.cancelScheduledValues(ctx.currentTime);
				master.gain.linearRampToValueAtTime(this.soundOn ? 0.55 : 0, ctx.currentTime + 0.25);
				if (this.soundOn && ctx.state === 'suspended' && !this.paused) ctx.resume();
				if (this.soundOn && this.audio.usingBgm && this.audio.bgm && this.audio.bgm.paused && !this.paused) this.audio.bgm.play().catch(() => {});
			}
		},
		// 跨域 iframe 里无手势的 play() 可能被拒；借任意翻页手势补播。
		ensureBgm() {
			const a = this.audio;
			if (a && a.usingBgm && a.bgm && a.bgm.paused && this.soundOn && !this.paused) a.bgm.play().catch(() => {});
		},
		chime(i) {
			if (!this.audio || !this.soundOn) return;
			const { ctx, master } = this.audio;
			const scale = [440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5];
			const f = scale[i % scale.length];
			const t = ctx.currentTime;
			const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
			const g = ctx.createGain();
			g.gain.setValueAtTime(0.0001, t);
			g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
			g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
			o.connect(g); g.connect(master);
			const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
			const g2 = ctx.createGain();
			g2.gain.setValueAtTime(0.0001, t);
			g2.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
			g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
			o2.connect(g2); g2.connect(master);
			o.start(t); o2.start(t); o.stop(t + 1.7); o2.stop(t + 1);
		},
		whoosh() {
			if (!this.audio || !this.soundOn || !this.noiseBuf) return;
			const { ctx, master } = this.audio;
			const t = ctx.currentTime;
			const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
			const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
			f.frequency.setValueAtTime(300, t);
			f.frequency.exponentialRampToValueAtTime(1400, t + 0.28);
			const g = ctx.createGain();
			g.gain.setValueAtTime(0.0001, t);
			g.gain.exponentialRampToValueAtTime(0.07, t + 0.06);
			g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
			src.connect(f); f.connect(g); g.connect(master);
			src.start(t); src.stop(t + 0.4);
		},
		stamp() {
			if (!this.audio || !this.soundOn) return;
			const { ctx, master } = this.audio;
			const t = ctx.currentTime;
			const o = ctx.createOscillator(); o.type = 'sine';
			o.frequency.setValueAtTime(120, t);
			o.frequency.exponentialRampToValueAtTime(65, t + 0.3);
			const g = ctx.createGain();
			g.gain.setValueAtTime(0.0001, t);
			g.gain.exponentialRampToValueAtTime(0.22, t + 0.015);
			g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
			o.connect(g); g.connect(master);
			o.start(t); o.stop(t + 0.6);
		},
		/* ---------- 年度卡片 ---------- */
		proxyAvatar(url) {
			return new URL('api/avatar?url=' + encodeURIComponent(url), document.baseURI).href;
		},
		loadAvatar(url) {
			return new Promise(resolve => {
				if (!url) return resolve(null);
				const img = new Image();
				const timer = setTimeout(() => { img.src = ''; resolve(null); }, 4000);
				img.crossOrigin = 'anonymous';
				img.referrerPolicy = 'no-referrer';
				img.onload = () => { clearTimeout(timer); resolve(img); };
				img.onerror = () => { clearTimeout(timer); resolve(null); };
				img.src = this.proxyAvatar(url);
			});
		},
		async makeCard() {
			if (this.shareBusy) return;
			this.shareBusy = true;
			try {
				const avatar = await this.loadAvatar(this.report.user && this.report.user.avatar_url);
				this.shareCard = this.renderCard(avatar);
			} catch (e) {
				try { this.shareCard = this.renderCard(null); }
				catch (e2) { this.toast(this.$t('report.cardFailed')); }
			}
			this.shareBusy = false;
		},
		renderCard(avatar) {
			const W = 750, H = 1200;
			const canvas = document.createElement('canvas');
			canvas.width = W; canvas.height = H;
			const ctx = canvas.getContext('2d');
			const bg = ctx.createLinearGradient(0, 0, W * 0.4, H);
			bg.addColorStop(0, '#101c2c'); bg.addColorStop(0.5, '#12291f'); bg.addColorStop(1, '#241a0e');
			ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
			for (let n = 1; n <= 8; n++) {
				ctx.beginPath();
				ctx.arc(640, 130, 30 + n * 26, 0, Math.PI * 2);
				ctx.strokeStyle = n % 2 ? 'rgba(245,166,35,' + (0.5 - n * 0.045) + ')' : 'rgba(159,211,86,' + (0.3 - n * 0.03) + ')';
				ctx.lineWidth = n === 3 ? 3 : 1.4;
				ctx.stroke();
			}
			let seed = this.year * 7919;
			const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
			for (let i = 0; i < 46; i++) {
				const x = rand() * W, y = rand() * H, r = 1 + rand() * 2.6;
				ctx.fillStyle = 'rgba(245,' + Math.round(170 + rand() * 60) + ',60,' + (0.12 + rand() * 0.4) + ')';
				ctx.fillRect(x, y, r, r);
			}
			const serif = 'Georgia, "Noto Serif SC", "SimSun", serif';
			const sans = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
			ctx.fillStyle = '#f3e9d2';
			ctx.font = 'bold 130px ' + serif;
			ctx.fillText(String(this.year), 56, 210);
			ctx.font = '34px ' + sans;
			ctx.fillStyle = '#a8b8c8';
			ctx.fillText(this.$t('report.cardBrand'), 60, 268);
			ctx.font = 'bold 62px ' + serif;
			ctx.fillStyle = '#f5a623';
			ctx.fillText(this.$t('persona.' + this.persona.key + '.title'), 56, 390);
			ctx.font = '26px ' + sans;
			ctx.fillStyle = '#a8b8c8';
			ctx.fillText(this.$t('persona.' + this.persona.key + '.subtitle'), 60, 440);
			const ay = 520;
			ctx.save();
			ctx.beginPath(); ctx.arc(106, ay, 46, 0, Math.PI * 2); ctx.closePath();
			ctx.fillStyle = 'rgba(245,166,35,0.18)'; ctx.fill();
			ctx.clip();
			if (avatar) { try { ctx.drawImage(avatar, 60, ay - 46, 92, 92); } catch (e) {} }
			else {
				ctx.fillStyle = '#f5a623'; ctx.font = 'bold 44px ' + sans; ctx.textAlign = 'center';
				ctx.fillText(this.userInitial, 106, ay + 16); ctx.textAlign = 'left';
			}
			ctx.restore();
			ctx.beginPath(); ctx.arc(106, ay, 46, 0, Math.PI * 2);
			ctx.strokeStyle = 'rgba(245,166,35,0.6)'; ctx.lineWidth = 2; ctx.stroke();
			ctx.fillStyle = '#f3e9d2'; ctx.font = 'bold 36px ' + sans;
			ctx.fillText(this.userName, 176, ay + 12);
			const stats = [
				[this.fmtDuration(this.r.reading_seconds), this.$t('report.readingTime')],
				[String(this.r.books_touched), this.$t('report.booksShort')],
				[this.fmtChars(this.w.total_chars), this.$t('report.charsShort')],
				[String(this.w.active_days), this.$t('report.daysShort')],
				[String(this.c.likes_received), this.$t('report.likesShort')],
				[String(this.c.followers), this.$t('report.followersShort')],
			];
			const gx = 60, gy = 640, cw = 315, chh = 130;
			stats.forEach((s, i) => {
				const col = i % 2, row = Math.floor(i / 2);
				const x = gx + col * (cw + 20), y = gy + row * (chh + 16);
				ctx.fillStyle = 'rgba(243,233,210,0.05)';
				this.roundRect(ctx, x, y, cw, chh, 18); ctx.fill();
				ctx.strokeStyle = 'rgba(245,166,35,0.22)'; ctx.lineWidth = 1;
				this.roundRect(ctx, x, y, cw, chh, 18); ctx.stroke();
				ctx.fillStyle = '#f3e9d2'; ctx.font = 'bold 42px ' + serif;
				ctx.fillText(s[0], x + 24, y + 60);
				ctx.fillStyle = '#a8b8c8'; ctx.font = '24px ' + sans;
				ctx.fillText(s[1], x + 24, y + 100);
			});
			ctx.strokeStyle = 'rgba(243,233,210,0.18)';
			ctx.beginPath(); ctx.moveTo(60, 1100); ctx.lineTo(690, 1100); ctx.stroke();
			ctx.fillStyle = '#f3e9d2'; ctx.font = '26px ' + sans;
			ctx.fillText(this.$t('report.cardFooter'), 60, 1142);
			ctx.fillStyle = 'rgba(168,184,200,0.75)'; ctx.font = '22px ' + sans;
			ctx.textAlign = 'right';
			ctx.fillText('miniapps.loghome.ink/log-annual-report', 690, 1178);
			ctx.textAlign = 'left';
			return canvas.toDataURL('image/png');
		},
		roundRect(ctx, x, y, w, h, r) {
			ctx.beginPath();
			ctx.moveTo(x + r, y);
			ctx.arcTo(x + w, y, x + w, y + h, r);
			ctx.arcTo(x + w, y + h, x, y + h, r);
			ctx.arcTo(x, y + h, x, y, r);
			ctx.arcTo(x, y, x + w, y, r);
			ctx.closePath();
		},
		toast(msg) {
			const el = document.createElement('div');
			el.className = 'toast'; el.textContent = msg;
			document.body.append(el);
			setTimeout(() => el.remove(), 2500);
		},
		/* ---------- 格式化 ---------- */
		fmtDate(s) {
			if (!s) return '';
			const parts = String(s).slice(0, 10).split('-');
			if (parts.length !== 3) return String(s);
			const y = Number(parts[0]), m = Number(parts[1]), d = Number(parts[2]);
			if (this.$i18n.locale === 'en') {
				const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
				return months[m - 1] + ' ' + d + ', ' + y;
			}
			return y + '年' + m + '月' + d + '日';
		},
		fmtMonthDay(s) {
			if (!s) return '';
			const parts = String(s).slice(0, 10).split('-');
			if (parts.length !== 3) return String(s);
			const m = Number(parts[1]), d = Number(parts[2]);
			return this.$i18n.locale === 'en' ? m + '/' + d : m + '月' + d + '日';
		},
		fmtHour(h) {
			const hour = Number(h) || 0;
			return this.$i18n.locale === 'en' ? (hour % 12 || 12) + (hour < 12 ? ' AM' : ' PM') : '凌晨 ' + hour + ' 点';
		},
		fmtNum(n) {
			const v = Number(n) || 0;
			if (this.$i18n.locale === 'en') return v >= 1000000 ? (v / 1000000).toFixed(1) + 'M' : v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v);
			return v >= 10000 ? (v / 10000).toFixed(1) + '万' : String(v);
		},
		fmtChars(n) {
			const v = Number(n) || 0;
			if (this.$i18n.locale === 'en') return v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v);
			return v >= 10000 ? (v / 10000).toFixed(1) + '万' : String(v);
		},
		fmtDuration(sec) {
			const s = Number(sec) || 0;
			const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
			if (this.$i18n.locale === 'en') return h > 0 ? h + 'h ' + m + 'm' : m + 'm';
			return h > 0 ? h + ' 小时 ' + m + ' 分' : m + ' 分钟';
		},
		genreName(g) {
			const map = this.$i18n.locale === 'en' ? GENRE_EN : GENRE_ZH;
			return map[g] || g;
		},
		barHeight(v) {
			const max = this.peakMonthChars || 1;
			return Math.max(3, Math.round((Number(v) || 0) / max * 100)) + '%';
		},
	},
};
</script>

<style lang="scss">
.report-root {
	position: fixed;
	inset: 0;
	overflow: hidden;
	background: #0b1420;
	color: #f3e9d2;
	user-select: none;
	-webkit-user-select: none;
	font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
}
.ambient { position: absolute; inset: 0; z-index: 3; pointer-events: none; }
.topbar {
	position: absolute;
	top: calc(12px + var(--loghome-safe-top, 0px));
	left: 0; right: 0;
	z-index: 6;
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 0 28rpx;
}
.brand { display: flex; align-items: center; gap: 12rpx; font-size: 24rpx; color: rgba(243, 233, 210, 0.8); letter-spacing: 2rpx; }
.brand-ring {
	width: 28rpx; height: 28rpx; border-radius: 50%;
	border: 3rpx solid #f5a623;
	box-shadow: inset 0 0 0 3rpx rgba(245, 166, 35, 0.35), 0 0 12rpx rgba(245, 166, 35, 0.5);
}
.brand-year { color: #f5a623; font-family: Georgia, serif; font-weight: bold; }
.sound-btn {
	width: 64rpx; height: 64rpx;
	display: flex; align-items: center; justify-content: center;
	border-radius: 50%;
	border: 1px solid rgba(245, 166, 35, 0.45);
	background: rgba(11, 20, 32, 0.55);
	color: #f5a623;
	cursor: pointer;
	transition: transform 0.2s, background 0.2s;
	&:active { transform: scale(0.9); }
	&.off { color: #a8b8c8; border-color: rgba(168, 184, 200, 0.35); }
}
.pages {
	position: absolute; inset: 0;
	z-index: 2;
	transition: transform 0.72s cubic-bezier(0.22, 1, 0.36, 1);
	will-change: transform;
}
.page {
	position: relative;
	height: 100%;
	overflow: hidden;
	display: flex;
	align-items: center;
	justify-content: center;
}
.page-inner {
	position: relative;
	z-index: 2;
	width: 100%;
	max-width: 520px;
	max-height: 100%;
	overflow-y: auto;
	padding: calc(96px + var(--loghome-safe-top, 0px)) 48rpx calc(80px + var(--loghome-safe-bottom, 0px));
	box-sizing: border-box;
	text-align: center;
	touch-action: pan-y;
	overscroll-behavior: contain;
	scrollbar-width: thin;
	scrollbar-color: rgba(245, 166, 35, 0.45) rgba(11, 20, 32, 0.6);
	&.wide { padding-left: 32rpx; padding-right: 32rpx; }
}
.pg-cover { background: radial-gradient(120% 90% at 50% 28%, #1a2f42 0%, #0d1826 55%, #0b1420 100%); }
.pg-journey { background: linear-gradient(165deg, #101c2c 0%, #0e2419 100%); }
.pg-reading { background: linear-gradient(170deg, #0c2233 0%, #0a1a2a 100%); }
.pg-topbook { background: radial-gradient(100% 80% at 50% 30%, #241a38 0%, #14101f 60%, #0d0b18 100%); }
.pg-latenight { background: linear-gradient(180deg, #0a0f1e 0%, #101a30 100%); }
.pg-writing { background: linear-gradient(165deg, #2a1e10 0%, #160f08 100%); }
.pg-calendar { background: linear-gradient(170deg, #14200f 0%, #0c140a 100%); }
.pg-community { background: linear-gradient(165deg, #2a161c 0%, #160c11 100%); }
.pg-forest { background: linear-gradient(165deg, #0f2a1a 0%, #0a1a10 100%); }
.pg-summary { background: radial-gradient(110% 80% at 50% 20%, #2a2010 0%, #14181f 55%, #0b1420 100%); }

.rise { opacity: 0; transform: translateY(26px); }
.page.active .rise {
	opacity: 1; transform: translateY(0);
	transition: opacity 0.7s ease, transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
}
.page.active .rise:nth-child(1) { transition-delay: 0.08s; }
.page.active .rise:nth-child(2) { transition-delay: 0.18s; }
.page.active .rise:nth-child(3) { transition-delay: 0.28s; }
.page.active .rise:nth-child(4) { transition-delay: 0.38s; }
.page.active .rise:nth-child(5) { transition-delay: 0.48s; }
.page.active .rise:nth-child(6) { transition-delay: 0.58s; }
.page.active .rise:nth-child(7) { transition-delay: 0.68s; }
.page.active .rise:nth-child(8) { transition-delay: 0.78s; }

.kicker { font-size: 24rpx; letter-spacing: 6rpx; color: #f5a623; margin: 0 0 18rpx; text-transform: uppercase; }
.page-title { font-size: 44rpx; font-weight: 700; margin: 0 0 30rpx; color: #f3e9d2; font-family: Georgia, "Noto Serif SC", "SimSun", serif; }
.lead { font-size: 32rpx; line-height: 1.7; color: #f3e9d2; margin: 22rpx 0; }
.body-line { font-size: 28rpx; line-height: 1.7; color: #a8b8c8; margin: 14rpx 0; }
.foot-line { font-size: 25rpx; line-height: 1.6; color: rgba(168, 184, 200, 0.85); margin: 16rpx 0 0; }
.big-num { display: flex; align-items: baseline; justify-content: center; gap: 14rpx; margin: 26rpx 0 8rpx; }
.num { font-family: Georgia, "Noto Serif SC", serif; font-size: 128rpx; font-weight: bold; color: #f5a623; line-height: 1; text-shadow: 0 0 40rpx rgba(245, 166, 35, 0.45); }
.unit { font-size: 30rpx; color: #a8b8c8; }
.stat-hero { display: flex; align-items: baseline; justify-content: center; gap: 14rpx; margin: 20rpx 0 6rpx;
	.num { font-size: 104rpx; }
}
.stat-row { display: flex; justify-content: center; gap: 24rpx; margin: 34rpx 0 10rpx; flex-wrap: wrap; }
.stat-cell {
	min-width: 200rpx;
	padding: 24rpx 30rpx;
	border-radius: 20rpx;
	background: rgba(243, 233, 210, 0.05);
	border: 1px solid rgba(245, 166, 35, 0.22);
	display: flex; flex-direction: column; gap: 10rpx;
}
.stat-value { font-size: 40rpx; font-weight: bold; color: #f3e9d2; font-family: Georgia, serif;
	&.red { color: #ff6b5e; text-shadow: 0 0 24rpx rgba(255, 107, 94, 0.4); }
}
.num-sm { font-family: Georgia, serif; }
.stat-label { font-size: 23rpx; color: #a8b8c8; }
.genre-chip {
	display: inline-block; margin-top: 30rpx;
	padding: 14rpx 34rpx; border-radius: 999rpx;
	font-size: 27rpx; color: #9fd356;
	border: 1px solid rgba(159, 211, 86, 0.5);
	background: rgba(159, 211, 86, 0.08);
}

/* 封面 */
.cover-inner { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100%; }
.cover-rings { position: absolute; top: 6%; left: 50%; transform: translateX(-50%); width: 640rpx; height: 640rpx; opacity: 0.8; pointer-events: none; }
@keyframes ringDraw { to { stroke-dashoffset: 0; } }
.cover-year { font-family: Georgia, serif; font-size: 150rpx; font-weight: bold; color: #f3e9d2; line-height: 1; margin-top: 60rpx; text-shadow: 0 0 60rpx rgba(245, 166, 35, 0.5); }
.cover-title { font-size: 56rpx; margin: 20rpx 0 10rpx; color: #f5a623; letter-spacing: 8rpx; font-family: Georgia, "Noto Serif SC", "SimSun", serif; }
.cover-sub { font-size: 27rpx; color: #a8b8c8; margin: 0 0 44rpx; letter-spacing: 2rpx; }
.cover-user { display: flex; align-items: center; gap: 18rpx; margin-bottom: 52rpx; }
.cover-avatar { width: 84rpx; height: 84rpx; border-radius: 50%; border: 2rpx solid rgba(245, 166, 35, 0.65); object-fit: cover;
	&.fallback { display: flex; align-items: center; justify-content: center; background: rgba(245, 166, 35, 0.18); color: #f5a623; font-size: 36rpx; font-weight: bold; }
}
.cover-name { font-size: 32rpx; color: #f3e9d2; }
.cta {
	display: inline-block;
	padding: 24rpx 64rpx;
	border-radius: 999rpx;
	border: none;
	font-size: 30rpx;
	font-weight: bold;
	color: #1c1206;
	background: linear-gradient(120deg, #f5a623, #ea7034);
	box-shadow: 0 8rpx 32rpx rgba(234, 112, 52, 0.45);
	cursor: pointer;
	transition: transform 0.2s, box-shadow 0.2s;
	text-decoration: none;
	&:active { transform: scale(0.95); }
	&:disabled { opacity: 0.6; cursor: wait; }
	&.ghost {
		background: transparent;
		color: #f3e9d2;
		border: 1px solid rgba(243, 233, 210, 0.4);
		box-shadow: none;
	}
}
.cover-note { font-size: 22rpx; color: rgba(168, 184, 200, 0.6); margin-top: 34rpx; }
.cover-credit { font-size: 20rpx; color: rgba(168, 184, 200, 0.42); margin-top: 12rpx; letter-spacing: 1rpx; }

/* 相遇 */
.ring-line { font-size: 27rpx; color: #9fd356; margin-top: 30rpx; letter-spacing: 2rpx; }

/* 最读 */
.book-stage { position: relative; display: flex; justify-content: center; margin: 26rpx 0 30rpx; }
.book-glow { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 420rpx; height: 420rpx; border-radius: 50%; background: radial-gradient(circle, rgba(245, 166, 35, 0.3) 0%, transparent 70%); filter: blur(6px); }
.book-cover {
	position: relative;
	width: 280rpx; height: 380rpx;
	object-fit: cover;
	border-radius: 12rpx;
	box-shadow: 0 24rpx 60rpx rgba(0, 0, 0, 0.6), 0 0 0 1px solid rgba(245, 166, 35, 0.3);
	transform: rotate(-2deg);
}
.book-spine {
	display: flex; align-items: center; justify-content: center;
	background: linear-gradient(150deg, #3a2c18, #241a0e);
	span { font-size: 90rpx; color: #f5a623; font-family: Georgia, "Noto Serif SC", serif; }
}
.book-name { font-size: 42rpx; margin: 10rpx 0 6rpx; color: #f3e9d2; font-family: Georgia, "Noto Serif SC", "SimSun", serif; }
.book-author { font-size: 26rpx; color: #a8b8c8; margin: 0 0 10rpx; }

/* 深夜 */
.moon {
	width: 130rpx; height: 130rpx; border-radius: 50%;
	margin: 0 auto 30rpx;
	background: radial-gradient(circle at 38% 35%, #fdf6e3, #e8d9a8 60%, #c9b878);
	box-shadow: 0 0 60rpx rgba(253, 246, 227, 0.4), 0 0 140rpx rgba(130, 160, 255, 0.25);
}
.night-date { font-size: 34rpx; color: #8ca0ff; font-family: Georgia, serif; margin: 16rpx 0; letter-spacing: 2rpx; }

/* 日历 */
.heat-wrap { margin: 26rpx 0 10rpx; }
.heat-months { display: flex; justify-content: space-between; font-size: 19rpx; color: rgba(168, 184, 200, 0.7); margin-bottom: 8rpx; padding: 0 2rpx; }
.heat {
	display: grid;
	grid-template-rows: repeat(7, 1fr);
	grid-auto-flow: column;
	grid-auto-columns: 1fr;
	gap: 3rpx;
	width: 100%;
}
.heat-cell { aspect-ratio: 1; border-radius: 2rpx; background: rgba(243, 233, 210, 0.06);
	&.lv-1 { background: transparent; }
	&.lv1 { background: #3d4a33; }
	&.lv2 { background: #7a6a2f; }
	&.lv3 { background: #c98a2d; }
	&.lv4 { background: #f5a623; box-shadow: 0 0 6rpx rgba(245, 166, 35, 0.7); }
}
.heat-legend { display: flex; align-items: center; justify-content: flex-end; gap: 6rpx; margin-top: 10rpx; font-size: 19rpx; color: rgba(168, 184, 200, 0.7);
	.heat-cell { width: 16rpx; height: 16rpx; aspect-ratio: auto; }
}
.month-bars { display: flex; align-items: flex-end; gap: 8rpx; height: 160rpx; margin: 34rpx 0 6rpx; }
.mbar-col { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; gap: 8rpx; }
.mbar { width: 100%; border-radius: 6rpx 6rpx 2rpx 2rpx; background: linear-gradient(180deg, rgba(159, 211, 86, 0.75), rgba(159, 211, 86, 0.25)); min-height: 3px; transition: height 0.8s cubic-bezier(0.22, 1, 0.36, 1); }
.mbar-col.peak .mbar { background: linear-gradient(180deg, #f5a623, rgba(234, 112, 52, 0.4)); box-shadow: 0 0 18rpx rgba(245, 166, 35, 0.5); }
.mbar-label { font-size: 19rpx; color: rgba(168, 184, 200, 0.7); }

/* 社区 */
.tile-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 22rpx; margin: 26rpx 0; }
.tile {
	padding: 34rpx 20rpx;
	border-radius: 22rpx;
	background: rgba(243, 233, 210, 0.05);
	border: 1px solid rgba(240, 130, 150, 0.25);
	display: flex; flex-direction: column; gap: 12rpx;
	&.warm { border-color: rgba(245, 166, 35, 0.5); background: rgba(245, 166, 35, 0.08); }
}
.tile-num { font-size: 60rpx; font-weight: bold; color: #f3e9d2; font-family: Georgia, serif; }
.tile.warm .tile-num { color: #f5a623; }
.tile-label { font-size: 24rpx; color: #a8b8c8; }

/* 总结 */
.seal { position: relative; width: 170rpx; height: 170rpx; margin: 0 auto 20rpx;
	svg { width: 100%; height: 100%; animation: sealSpin 24s linear infinite; }
}
@keyframes sealSpin { to { transform: rotate(360deg); } }
.seal-year { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-family: Georgia, serif; font-size: 44rpx; font-weight: bold; color: #f5a623; }
.persona-title { font-size: 62rpx; margin: 10rpx 0; color: #f5a623; font-family: Georgia, "Noto Serif SC", "SimSun", serif; text-shadow: 0 0 44rpx rgba(245, 166, 35, 0.5); letter-spacing: 4rpx; }
.persona-sub { font-size: 27rpx; color: #a8b8c8; margin: 0 0 30rpx; line-height: 1.6; }
.summary-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16rpx; margin-bottom: 36rpx; }
.sum-cell { padding: 22rpx 8rpx; border-radius: 16rpx; background: rgba(243, 233, 210, 0.05); border: 1px solid rgba(245, 166, 35, 0.18); display: flex; flex-direction: column; gap: 8rpx; }
.sum-value { font-size: 30rpx; font-weight: bold; color: #f3e9d2; font-family: Georgia, serif; }
.sum-label { font-size: 20rpx; color: #a8b8c8; }
.summary-actions { display: flex; flex-direction: column; align-items: center; gap: 20rpx; }
.data-note { font-size: 20rpx; color: rgba(168, 184, 200, 0.55); margin-top: 30rpx; }

/* 导航 */
.dots { position: absolute; right: 18rpx; top: 50%; transform: translateY(-50%); z-index: 6; display: flex; flex-direction: column; gap: 16rpx; }
.dot {
	width: 14rpx; height: 14rpx; padding: 0;
	border-radius: 50%;
	border: 1px solid rgba(243, 233, 210, 0.45);
	background: transparent;
	cursor: pointer;
	transition: all 0.3s;
	&.on { background: #f5a623; border-color: #f5a623; box-shadow: 0 0 12rpx rgba(245, 166, 35, 0.8); transform: scale(1.25); }
}
.page-num { position: absolute; left: 30rpx; bottom: calc(24px + var(--loghome-safe-bottom, 0px)); z-index: 6; font-size: 22rpx; color: rgba(168, 184, 200, 0.65); font-family: Georgia, serif; letter-spacing: 2rpx; }
.swipe-hint { position: absolute; bottom: calc(20px + var(--loghome-safe-bottom, 0px)); left: 50%; transform: translateX(-50%); z-index: 6; display: flex; flex-direction: column; align-items: center; gap: 4rpx; opacity: 0.75;
	i { width: 18rpx; height: 18rpx; border-right: 2px solid #f5a623; border-bottom: 2px solid #f5a623; transform: rotate(45deg); animation: hintBob 1.6s ease-in-out infinite; }
	i:nth-child(2) { animation-delay: 0.2s; opacity: 0.5; }
}
@keyframes hintBob { 0%, 100% { transform: rotate(45deg) translate(0, 0); opacity: 0.4; } 50% { transform: rotate(45deg) translate(5rpx, 5rpx); opacity: 1; } }

/* 分享卡片 */
.share-overlay {
	position: fixed; inset: 0; z-index: 20;
	background: rgba(5, 10, 16, 0.88);
	backdrop-filter: blur(8px);
	display: flex; align-items: center; justify-content: center;
	padding: 30rpx;
	box-sizing: border-box;
}
.share-panel { max-width: 560rpx; width: 100%; max-height: 92vh; overflow-y: auto; text-align: center; scrollbar-width: thin; scrollbar-color: rgba(245, 166, 35, 0.45) transparent; }
.share-img { width: 100%; border-radius: 18rpx; box-shadow: 0 24rpx 80rpx rgba(0, 0, 0, 0.7), 0 0 0 1px solid rgba(245, 166, 35, 0.35); }
.share-actions { display: flex; justify-content: center; gap: 20rpx; margin-top: 28rpx; flex-wrap: wrap; }
.share-tip { font-size: 22rpx; color: rgba(168, 184, 200, 0.7); margin-top: 20rpx; }

@media (prefers-reduced-motion: reduce) {
	.pages { transition: none; }
	.rise, .page.active .rise { transition: none; opacity: 1; transform: none; }
	.cover-rings circle { animation: none !important; stroke-dashoffset: 0 !important; }
	.seal svg { animation: none; }
	.swipe-hint i { animation: none; }
}
</style>