<template>
<div class="report-root" :class="['mood-' + currentKind, { 'is-started': started, 'is-opening': opening }]"
	@pointermove="onRootPointer">

	<!-- 电影级镜头炫光切场层 -->
	<div class="camera-flare" :key="'flare-' + cutKey" v-if="cutKey > 0" aria-hidden="true"></div>

	<!-- 粒子与烟花氛围画布 -->
	<canvas ref="ambient" class="ambient"></canvas>
	<div class="film-grain" aria-hidden="true"></div>

	<!-- 底部极细故事进度条 -->
	<div class="story-bar" v-if="started" role="tablist" :aria-label="$t('report.pagesLabel')">
		<button v-for="(page, i) in pages" :key="page.id" class="story-seg"
			:class="{ done: i < index, active: i === index }"
			@click="go(i)" :aria-label="(i + 1) + ' / ' + pages.length">
			<span class="story-fill"></span>
		</button>
	</div>

	<!-- 极简浮动底栏（亮色背景自动切换深墨色） -->
	<header class="topbar" :class="{ shifted: started, 'ink-dark': isLightScene }">
		<div class="brand">
			<span class="brand-mark" aria-hidden="true"></span>
			<span class="brand-text">{{ $t('report.brand') }}</span>
		</div>
		<button class="sound-btn" :class="{ off: !soundOn, playing: soundOn && started && !paused }" @click="toggleSound"
			:aria-label="soundOn ? $t('report.mute') : $t('report.unmute')" :title="soundOn ? $t('report.mute') : $t('report.unmute')">
			<span class="sound-bars" v-if="soundOn" aria-hidden="true"><i></i><i></i><i></i></span>
			<svg v-else viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
				<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/>
				<path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
			</svg>
		</button>
	</header>

	<!-- 3D 景深摄影机舞台（零滚动、Z轴推拉叠化） -->
	<div class="camera-viewport"
		@touchstart="onTouchStart" @touchmove="onTouchMove" @touchend="onTouchEnd" @touchcancel="onTouchCancel" @wheel="onWheel">

		<section v-for="(page, i) in pages" :key="page.id"
			class="scene"
			:class="[
				'sc-' + page.kind,
				'kb-' + (i % 4),
				page.kind === 'peaktime' && r.peak_slot ? 'period-' + r.peak_slot.period : '',
				sceneStateClass(i)
			]">

			<!-- Plane 0: 全画幅手绘场景层（Ken Burns 缓慢推拉摇移） -->
			<div class="scene-bg" :style="sceneBgStyle(page)" aria-hidden="true"></div>
			<div class="scene-tint" :style="sceneTintStyle(page)" aria-hidden="true"></div>
			<div class="scene-scrim" aria-hidden="true"></div>

			<!-- ==================== 0. 封面（海报大片式左对齐 + 右下角圆钮） ==================== -->
			<div v-if="page.kind === 'cover'" class="stage stage-cover">
				<div class="cover-top cine d1">
					<span class="user-chip">
						<img v-if="userAvatar" class="chip-avatar" :src="userAvatar" alt="" referrerpolicy="no-referrer" @error="avatarBroken = true">
						<span v-else class="chip-avatar fallback">{{ userInitial }}</span>
						<span class="chip-name">@{{ userName }}</span>
					</span>
				</div>

				<div class="cover-poster">
					<p class="poster-script cine-left d2">{{ $t('report.coverLine1') }}</p>
					<p class="poster-script indent cine-left d3">{{ $t('report.coverLine2') }}</p>
					<p class="poster-sub cine d4">{{ $t('report.coverSub') }}</p>
				</div>

				<div class="cover-bottom">
					<div class="cover-title-block cine-left d4">
						<span class="cover-year-num">{{ year }}</span>
						<h1 class="cover-main-title">{{ $t('report.title') }}</h1>
						<p class="cover-bgm">{{ $t('report.bgmCredit') }}</p>
					</div>
					<button class="launch-orb cine-zoom d5" @click="start" :aria-label="$t('report.open')">
						<span class="orb-circle">
							<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
								<path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
							</svg>
						</span>
						<span class="orb-label">{{ $t('report.open') }}</span>
					</button>
				</div>
			</div>

			<!-- ==================== 1. 相遇（3D 悬浮透视层 + 星夜林间叙事） ==================== -->
			<div v-else-if="page.kind === 'journey'" class="stage stage-journey">
				<div class="spatial-plane plane-top scene-mid" aria-hidden="true"></div>
				<div class="journey-prose">
					<template v-if="userRegisterDate">
						<p class="prose-date cine d1">{{ fmtDate(userRegisterDate) }}</p>
						<p class="prose-line cine d2">{{ $t('report.journeyMeet') }}</p>
						<div class="prose-gap"></div>
						<p class="prose-muted cine d3">{{ $t('report.journeyPass') }}</p>
						<p class="prose-hero cine-zoom d4">
							<span class="hero-inline" v-once data-counter="days_registered">0</span>
							<span class="hero-unit">{{ $t('report.dayUnit') }}</span>
						</p>
						<p class="prose-whisper cine d5">{{ $t('report.journeyRings', { n: yearsWithUs }) }}</p>
					</template>
					<template v-else>
						<p class="prose-hero cine-zoom d2"><span class="hero-inline">{{ year }}</span></p>
						<p class="prose-line cine d3">{{ $t('report.journeyUnknown') }}</p>
						<p class="prose-muted cine d4">{{ $t('report.journeyUnknownSub') }}</p>
					</template>
				</div>
				<div class="spatial-plane plane-bottom scene-mid" aria-hidden="true"></div>
			</div>

			<!-- ==================== 2. 阅读（左上杂志叙事 + 右下 3D 等轴测封面流） ==================== -->
			<div v-else-if="page.kind === 'reading'" class="stage stage-reading">
				<div class="iso-gallery scene-mid" v-if="r.cover_wall && r.cover_wall.length" aria-hidden="true">
					<div class="iso-track">
						<div v-for="(b, bi) in isoCovers" :key="'iso-' + bi" class="iso-card"
							:style="{ background: b.dominant_color || '#1f3647' }">
							<img v-if="b.pic_url && !brokenCovers[b.pic_url]" :src="proxyAvatar(b.pic_url)" alt="" referrerpolicy="no-referrer" @error="coverError($event, b.pic_url)">
							<span v-else>{{ (b.name || '木').slice(0, 1) }}</span>
						</div>
					</div>
				</div>

				<div class="reading-editorial">
					<p class="ed-lead cine-left d1">{{ $t('report.readingLead') }}</p>
					<p class="ed-giant cine-left d2">
						<span class="giant-num" v-once data-counter="books_touched">0</span>
						<span class="giant-unit">{{ $t('report.bookUnit') }}</span>
					</p>
					<p class="ed-detail cine-left d3">{{ $t('report.readingDurationLine', { time: fmtDuration(r.reading_seconds) }) }}</p>
					<p class="ed-detail cine-left d4" v-if="r.chapters_read > 0">{{ $t('report.chaptersLine', { n: r.chapters_read }) }}</p>
					<p class="ed-highlight cine-left d4" v-if="r.reading_percentile >= 50">{{ $t('report.beatReaders', { pct: r.reading_percentile }) }}</p>
				</div>

				<div class="reading-foot cine-right d5">
					<p v-if="r.favorite_genre">{{ $t('report.favoriteGenre', { genre: genreName(r.favorite_genre) }) }}</p>
					<p v-if="r.words_read > 0" class="muted">{{ $t('report.wordsRead', { n: fmtChars(r.words_read) }) }}</p>
				</div>
			</div>

			<!-- ==================== 3. 阅读风向（斜向光束海报排版 · 对标网易云 TOP5） ==================== -->
			<div v-else-if="page.kind === 'genres'" class="stage stage-genres">
				<div class="aurora-beam scene-mid" aria-hidden="true"></div>
				<p class="genres-corner-title cine-left d1">{{ $t('report.genresTitle') }}</p>

				<div class="diagonal-stack">
					<div v-for="(g, gi) in r.top_genres.slice(0, 5)" :key="g.name"
						class="diag-item cine" :class="'dg-' + gi" :style="{ transitionDelay: (0.14 + gi * 0.09) + 's' }">
						<span class="diag-name">{{ genreName(g.name) }}</span>
						<span class="diag-pct">{{ g.pct }}<small>%</small></span>
					</div>
				</div>

				<p class="genres-whisper cine-right d5">{{ $t('report.genresFoot') }}</p>
			</div>

			<!-- ==================== 4. 年度阅读色彩（漂浮圆泡封面云 + 极光底色宣言） ==================== -->
			<div v-else-if="page.kind === 'color'" class="stage stage-color">
				<div class="bubble-cloud scene-mid" aria-hidden="true">
					<div v-for="(item, ci) in r.cover_wall.slice(0, 9)" :key="'bub-' + ci"
						class="cover-bubble" :class="'b-' + ci"
						:style="{ background: item.dominant_color || '#2a3d45' }">
						<img v-if="item.pic_url && !brokenCovers[item.pic_url]" :src="proxyAvatar(item.pic_url)" alt="" referrerpolicy="no-referrer" @error="coverError($event, item.pic_url)">
						<span v-else>{{ (item.name || '书').slice(0, 1) }}</span>
					</div>
				</div>

				<div class="color-statement">
					<div class="color-title-row cine-left d2">
						<h2 class="color-big-name">{{ $t('colorNames.' + r.reading_color.name_key + '.name') }}</h2>
						<span class="color-chip" :style="{ background: r.reading_color.hex }">{{ (r.reading_color.hex || '').toUpperCase() }}</span>
					</div>
					<p class="color-lead cine-left d3">{{ $t('report.colorLead') }}</p>
					<p class="color-desc cine-left d4">{{ $t('colorNames.' + r.reading_color.name_key + '.desc') }}</p>
					<p class="color-meta cine-left d5">{{ $t('report.colorSub', { n: r.reading_color.sample_count || r.cover_wall.length }) }}</p>
				</div>
			</div>

			<!-- ==================== 5. 活跃时辰（字在落日晴海中 · 明暗剧烈切换） ==================== -->
			<div v-else-if="page.kind === 'peaktime'" class="stage stage-peaktime" :class="{ 'dark-ink': isLightScene }">
				<div class="sun-typography">
					<p class="sun-headline cine d1">{{ $t('report.peakTitle') }}</p>
					<p class="sun-clock cine-zoom d2">{{ fmtSlotHour(r.peak_slot.start_hour) }} - {{ fmtSlotHour(r.peak_slot.end_hour) }}</p>
					<p class="sun-sub cine d3">{{ $t('report.peakSub') }}</p>
				</div>

				<div class="horizon-pulse cine d4" aria-hidden="true">
					<span v-for="(val, hi) in r.active_hours" :key="hi" class="pulse-tick"
						:class="{ hot: isHotHour(hi) }" :style="{ height: hourTickHeight(val) }"></span>
				</div>

				<p class="sun-poem cine d5">{{ $t('report.peakPeriod.' + r.peak_slot.period) }}</p>
			</div>

			<!-- ==================== 6. 深夜（猫窗留白 + 左右错落子夜对话） ==================== -->
			<div v-else-if="page.kind === 'latenight'" class="stage stage-latenight">
				<div class="window-clock-wrap scene-mid">
					<span v-if="r.late_night.latest" class="led-clock cine d2">
						{{ fmtDigitalTime(r.late_night.latest.hour, r.late_night.latest.minute) }}
					</span>
				</div>

				<div class="midnight-dialogue">
					<template v-if="r.late_night.latest">
						<div class="mid-left cine-left d2">
							<p class="mid-date">{{ fmtMonthDay(r.late_night.latest.date) }}</p>
							<p class="mid-wake">{{ $t('report.lateWake') }}</p>
						</div>
						<div class="mid-right cine-right d3">
							<p class="mid-action">{{ lateActionLabel }}</p>
							<p class="mid-book">《{{ r.late_night.latest.book_name || $t('report.unknownBook') }}》</p>
						</div>
					</template>
					<p class="mid-count cine d4">{{ $t('report.latenightCount', { n: r.late_night.count }) }}</p>
				</div>
			</div>

			<!-- ==================== 7. 心动书摘（无框漂浮电影台词） ==================== -->
			<div v-else-if="page.kind === 'cento'" class="stage stage-cento">
				<div class="cento-header">
					<p class="cento-lead cine d1">{{ $t('report.centoLead') }}</p>
					<p class="cento-hero cine-zoom d2">
						<span class="giant-num" v-once data-counter="cento_count">0</span>
						<span class="giant-unit">{{ $t('report.centoUnit') }}</span>
					</p>
				</div>

				<div class="floating-quotes">
					<div v-for="(q, qi) in r.centos.highlights.slice(0, 3)" :key="qi"
						class="float-quote cine" :class="'fq-' + qi" :style="{ transitionDelay: (0.24 + qi * 0.14) + 's' }">
						<p class="fq-text">“{{ q.text }}”</p>
						<p class="fq-book" v-if="q.book_name">《{{ q.book_name }}》</p>
					</div>
				</div>

				<p class="cento-foot cine d5">{{ $t('report.centoSub') }}</p>
			</div>

			<!-- ==================== 8. 写作（暖灯钢笔书桌之上的手稿诗行） ==================== -->
			<div v-else-if="page.kind === 'writing'" class="stage stage-writing">
				<div class="manuscript-top">
					<p class="ms-lead cine-left d1">{{ $t('report.writingLead') }}</p>
					<p class="ms-giant cine-left d2">
						<span class="amber-num" v-once data-counter="total_chars">0</span>
						<span class="giant-unit">{{ $t('report.charUnit') }}</span>
					</p>
					<p class="ms-meta cine-left d3">
						{{ $t('report.writingDaysLine', { days: w.active_days, streak: w.longest_streak }) }}
					</p>
					<p class="ms-highlight cine-left d3" v-if="w.writing_percentile >= 50">
						{{ $t('report.beatWriters', { pct: w.writing_percentile }) }}
					</p>
					<div class="ms-notes cine-left d4">
						<p v-if="w.best_day">{{ $t('report.bestDay', { date: fmtMonthDay(w.best_day.date), n: fmtChars(w.best_day.chars) }) }}</p>
						<p v-if="w.chapters_published > 0 || w.novels_created > 0" class="muted">
							{{ $t('report.published', { chapters: w.chapters_published, novels: w.novels_created }) }}
						</p>
					</div>
				</div>
			</div>

			<!-- ==================== 9. 创作年历（无框 3×4 迷你月份点阵 · 零滚动） ==================== -->
			<div v-else-if="page.kind === 'calendar'" class="stage stage-calendar">
				<div class="cal-top cine-left d1">
					<p class="cal-headline">{{ $t('report.calendarLead', { days: w.active_days }) }}</p>
					<p class="cal-sub" v-if="w.longest_streak > 1">{{ $t('report.calendarStreak', { streak: w.longest_streak }) }}</p>
					<p class="cal-live">{{ calDetail || (peakMonthChars > 0 ? $t('report.peakMonth', { m: peakMonth + 1, n: fmtChars(peakMonthChars) }) : $t('report.tapCellHint')) }}</p>
				</div>

				<div class="year-matrix cine d2">
					<button v-for="m in monthMatrices" :key="m.month" type="button" class="mini-month"
						:class="{ selected: selectedMonth === m.month - 1, peak: m.month - 1 === peakMonth && peakMonthChars > 0 }"
						@click="selectMonth(m.month - 1, m.chars)">
						<span class="mm-title">{{ $t('report.monthUnit', { m: m.month }) }}</span>
						<span class="mm-dots">
							<i v-for="(lv, di) in m.days" :key="di" class="mm-dot" :class="'lv' + lv"></i>
						</span>
					</button>
				</div>

				<p v-if="w.top_novel" class="cal-foot cine d4">{{ $t('report.topNovel', { name: w.top_novel.name, n: fmtChars(w.top_novel.chars) }) }}</p>
			</div>

			<!-- ==================== 10. 荣耀与勋章（3D 倾斜阶梯绶带 + 星群） ==================== -->
			<div v-else-if="page.kind === 'honors'" class="stage stage-honors">
				<h2 class="honors-headline cine-left d1">{{ $t('report.honorsTitle') }}</h2>

				<div v-if="w.ranked_novels && w.ranked_novels.length" class="ribbon-stairs scene-mid">
					<p class="stairs-caption cine-left d2">{{ $t('report.rankedSub') }}</p>
					<div v-for="(rk, ri) in w.ranked_novels.slice(0, 3)" :key="rk.novel_id + '-' + ri"
						class="stair-bar cine-left" :class="'st-' + ri" :style="{ transitionDelay: (0.22 + ri * 0.12) + 's' }">
						<span class="stair-rank">#{{ ri + 1 }} · {{ boardName(rk.board) }}</span>
						<span class="stair-book">《{{ rk.name }}》</span>
					</div>
				</div>

				<div v-if="c.achievements && c.achievements.count > 0" class="star-badges cine d4">
					<p class="stairs-caption">{{ $t('report.achTitle', { n: c.achievements.count }) }}</p>
					<div class="badge-cloud">
						<span v-for="(ach, ai) in c.achievements.items.slice(0, 6)" :key="ai" class="star-node">
							<i>✦</i> {{ ach.title }}
						</span>
					</div>
				</div>
			</div>

			<!-- ==================== 11. 社区回声（错落交响数字排版 · 无网格方框） ==================== -->
			<div v-else-if="page.kind === 'community'" class="stage stage-community">
				<h2 class="comm-headline cine-left d1">{{ $t('report.communityTitle') }}</h2>

				<div class="echo-stagger">
					<div class="echo-line left cine-left d2" v-if="c.likes_received > 0 || c.comments_made === 0">
						<span class="echo-num warm" v-once data-counter="likes_received">0</span>
						<span class="echo-txt">{{ $t('report.likesReceived') }}</span>
					</div>
					<div class="echo-line right cine-right d3" v-if="c.comments_made > 0">
						<span class="echo-num" v-once data-counter="comments_made">0</span>
						<span class="echo-txt">{{ $t('report.commentsMade') }}</span>
					</div>
					<div class="echo-line left cine-left d3" v-if="c.followers > 0">
						<span class="echo-num" v-once data-counter="followers">0</span>
						<span class="echo-txt">{{ $t('report.newFollowers') }}</span>
					</div>
					<div class="echo-line right cine-right d4" v-if="c.posts_made > 0">
						<span class="echo-num" v-once data-counter="posts_made">0</span>
						<span class="echo-txt">{{ $t('report.postsMade') }}</span>
					</div>
				</div>

				<div class="comm-whisper cine d5">
					<p v-if="c.tipping_given && c.tipping_given.count > 0">
						{{ c.tipping_given.top_book_name ? $t('report.tipGivenLine', { n: c.tipping_given.count, book: c.tipping_given.top_book_name }) : $t('report.tipGivenSimple', { n: c.tipping_given.count }) }}
					</p>
					<p v-if="c.shares && c.shares.count > 0">{{ $t('report.shareLine', { n: c.shares.count, opens: c.shares.opens }) }}</p>
					<p class="muted">{{ $t('report.communityEcho') }}</p>
				</div>
			</div>

			<!-- ==================== 12. 林间与红石（秘林红石晶簇之上的灵动呼吸） ==================== -->
			<div v-else-if="page.kind === 'forest'" class="stage stage-forest">
				<div class="forest-upper">
					<p class="ed-lead cine d1">{{ $t('report.forestLead') }}</p>
					<p class="forest-hero cine-zoom d2">
						<span class="emerald-num" v-once data-counter="tree_exp">0</span>
						<span class="giant-unit">{{ $t('report.expUnit') }}</span>
					</p>

					<div class="forest-streams cine d3">
						<span v-if="f.harvest_count > 0">{{ $t('report.harvests', { n: f.harvest_count }) }}</span>
						<span v-if="f.redstone_earned > 0" class="ruby-line">◆ {{ $t('report.redstoneEarned', { n: fmtNum(f.redstone_earned) }) }}</span>
						<span v-if="f.redstone_spent > 0" class="ruby-line dim">◇ {{ $t('report.redstoneSpent', { n: fmtNum(f.redstone_spent) }) }}</span>
					</div>
				</div>

				<p class="forest-poem cine d5">{{ $t('report.forestLine') }}</p>
			</div>

			<!-- ==================== 13. 林间小秘密（反差萌聚光灯独白 · 对标红心小秘密） ==================== -->
			<div v-else-if="page.kind === 'secret'" class="stage stage-secret">
				<p class="secret-corner cine-left d1">{{ $t('report.secretTag') }}</p>

				<div class="secret-confession">
					<template v-if="f.steal.stolen_count > 0">
						<p class="sec-lead cine d2">{{ $t('report.secretStealLead') }}</p>
						<p class="sec-hero cine-zoom d3">
							<span class="amber-num" v-once data-counter="stolen_count">0</span>
							<span class="giant-unit">{{ $t('report.secretStealUnit') }}</span>
						</p>
						<p class="sec-sub cine d3">{{ $t('report.secretStealSub', { exp: f.steal.stolen_exp }) }}</p>
					</template>
					<p v-else class="sec-lead cine d2">{{ $t('report.secretRobbedOnly', { n: f.steal.robbed_count }) }}</p>

					<div class="sec-friends cine d4">
						<p v-if="f.steal.top_target" class="friend-line">{{ $t('report.secretTopTarget', { name: f.steal.top_target.name, n: f.steal.top_target.count }) }}</p>
						<p v-if="f.steal.top_raider" class="friend-line muted">{{ $t('report.secretTopRaider', { name: f.steal.top_raider.name, n: f.steal.top_raider.count }) }}</p>
					</div>
				</div>
			</div>

			<!-- ==================== 14. 年度最长情（破晓烟花高潮 + 3D 悬浮书） ==================== -->
			<div v-else-if="page.kind === 'topbook'" class="stage stage-topbook">
				<div class="topbook-head cine d1">
					<p class="tb-intro">{{ $t('report.topbookIntro') }}</p>
					<h2 class="tb-title">《{{ r.top_book.name }}》</h2>
					<p class="tb-author" v-if="r.top_book.author_name">{{ r.top_book.author_name }}</p>
				</div>

				<div class="book-float-stage scene-mid cine-zoom d2">
					<div class="book-aura" :style="topBookGlowStyle" aria-hidden="true"></div>
					<div class="book-artifact">
						<div class="book-crease" aria-hidden="true"></div>
						<img v-if="r.top_book.pic_url && !topBookCoverBroken" class="book-img" :src="proxyAvatar(r.top_book.pic_url)" alt=""
							referrerpolicy="no-referrer" @error="topBookCoverBroken = true">
						<div v-else class="book-img book-fallback"><span>{{ (r.top_book.name || '?').slice(0, 1) }}</span></div>
						<div class="book-gloss" aria-hidden="true"></div>
					</div>
				</div>

				<div class="topbook-story cine d4">
					<p class="tb-lead">{{ topBookLeadCopy }}</p>
					<p class="tb-foot" v-if="topBookFootCopy">{{ topBookFootCopy }}</p>
				</div>
			</div>

			<!-- ==================== 15. 年度印记与总结（逆光海岸终章 + 落印 + 四格海报触发） ==================== -->
			<div v-else-if="page.kind === 'summary'" class="stage stage-summary">
				<div class="finale-top">
					<div class="wax-seal-wrap" aria-hidden="true">
						<span class="seal-ripple"></span>
						<div class="wax-seal">
							<svg viewBox="0 0 120 120">
								<circle cx="60" cy="60" r="54" fill="rgba(232,168,73,0.08)" stroke="rgba(244,210,138,0.78)" stroke-width="1.6"/>
								<circle cx="60" cy="60" r="45" fill="none" stroke="rgba(244,210,138,0.38)" stroke-width="1" stroke-dasharray="3 4"/>
							</svg>
							<span>{{ year }}</span>
						</div>
					</div>
					<p class="sum-who cine d1">{{ $t('report.summaryLead', { name: userName, year }) }}</p>
					<h2 class="sum-persona cine-zoom d2">{{ $t('persona.' + persona.key + '.title') }}</h2>
					<p class="sum-sub cine d3">{{ $t('persona.' + persona.key + '.subtitle') }}</p>
				</div>

				<div class="open-stats-strip cine d3">
					<div class="os-item"><b>{{ fmtDuration(r.reading_seconds) }}</b><span>{{ $t('report.readingTime') }}</span></div>
					<div class="os-item"><b>{{ r.books_touched }}</b><span>{{ $t('report.booksShort') }}</span></div>
					<div class="os-item"><b>{{ fmtChars(w.total_chars) }}</b><span>{{ $t('report.charsShort') }}</span></div>
					<div class="os-item"><b>{{ w.active_days }}</b><span>{{ $t('report.daysShort') }}</span></div>
					<div class="os-item"><b>{{ c.likes_received }}</b><span>{{ $t('report.likesShort') }}</span></div>
					<div class="os-item"><b>{{ c.followers }}</b><span>{{ $t('report.followersShort') }}</span></div>
				</div>

				<div class="finale-actions cine d4">
					<button class="poster-btn" :disabled="shareBusy" @click="makeCard">
						{{ shareBusy ? $t('report.cardBusy') : $t('report.makeCard') }}
					</button>
					<button class="replay-link" @click="replay">↻ {{ $t('report.replay') }}</button>
					<p class="colophon">{{ $t('report.dataNote', { date: fmtDate((report.generated_at || '').slice(0, 10)) }) }}</p>
				</div>
			</div>

		</section>
	</div>

	<!-- 底部轻盈上滑微标 -->
	<div class="up-cue" :class="{ 'ink-dark': isLightScene }" v-if="started && index < pages.length - 1" aria-hidden="true">
		<span></span>
	</div>

	<!-- 零滚动全屏自适应四格海报弹窗 -->
	<div class="share-overlay" v-if="shareCard" @click.self="shareCard = null">
		<div class="share-dialog">
			<img class="share-preview" :src="shareCard" :alt="$t('report.cardAlt')">
			<div class="card-themes">
				<button v-for="th in cardThemes" :key="th.id" type="button" class="theme-chip"
					:class="{ active: cardTheme === th.id }" @click="switchCardTheme(th.id)">
					<i class="theme-swatch" :style="{ background: th.swatch }"></i>
					<span>{{ $t(th.labelKey) }}</span>
				</button>
			</div>
			<div class="share-btns">
				<button class="ghost-btn" @click="shareCard = null">{{ $t('common.close') }}</button>
			</div>
			<p class="share-tip">{{ $t('report.shareTip') }}</p>
		</div>
	</div>
</div>
</template>

<script>
import { createAmbient } from './ambient.js';
import { renderShareCard } from './shareCard.js';

const GENRE_ZH = { fantasy: '玄幻', romance: '言情', urban: '都市', scifi: '科幻', history: '历史', game: '游戏', sports: '体育', light: '轻小说', manga: '漫画', other: '其他' };
const GENRE_EN = { fantasy: 'Fantasy', romance: 'Romance', urban: 'Urban', scifi: 'Sci-Fi', history: 'History', game: 'Gaming', sports: 'Sports', light: 'Light Novel', manga: 'Manga', other: 'Other' };

const SCENE_ASSETS = {
	cover: 'assets/bg-cover.jpg',
	journey: 'assets/bg-journey.jpg',
	reading: 'assets/bg-reading.jpg',
	genres: 'assets/bg-reading.jpg',
	color: 'assets/bg-reading.jpg',
	peaktime: 'assets/bg-sunset.jpg',
	latenight: 'assets/bg-midnight.jpg',
	cento: 'assets/bg-reading.jpg',
	writing: 'assets/bg-writing.jpg',
	calendar: 'assets/bg-journey.jpg',
	honors: 'assets/bg-finale.jpg',
	community: 'assets/bg-forest.jpg',
	forest: 'assets/bg-forest.jpg',
	secret: 'assets/bg-forest.jpg',
	topbook: 'assets/bg-finale.jpg',
	summary: 'assets/bg-cover.jpg',
};

export default {
	name: 'AnnualReport',
	data() {
		return {
			index: 0,
			prevIndex: -1,
			cutKey: 0,
			cutTimer: 0,
			started: false,
			opening: false,
			soundOn: true,
			paused: false,
			shareCard: null,
			shareBusy: false,
			cardTheme: 'night',
			cachedAvatarImg: null,
			cachedTopBookImg: null,
			avatarBroken: false,
			topBookCoverBroken: false,
			brokenCovers: {},
			touchY: null,
			touchTime: 0,
			dragging: false,
			wheelLock: 0,
			tweens: [],
			raf: 0,
			audio: null,
			ambient: null,
			reducedMotion: false,
			selectedMonth: -1,
			calDetail: '',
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
		r() {
			return Object.assign({
				books_touched: 0, chapters_read: 0, reading_seconds: 0, words_read: 0,
				favorite_genre: null, top_genres: [], top_book: null,
				late_night: { count: 0, latest: null }, monthly_seconds: [],
				cover_wall: [], reading_color: null, reading_percentile: 0,
				centos: { count: 0, highlights: [] }, active_hours: [], peak_slot: null,
			}, this.report.reading || {});
		},
		w() {
			return Object.assign({
				active_days: 0, total_chars: 0, total_seconds: 0, longest_streak: 0,
				best_day: null, chapters_published: 0, novels_created: 0,
				calendar: [], monthly_chars: new Array(12).fill(0), weekday_chars: new Array(7).fill(0),
				writing_percentile: 0, ranked_novels: [], top_novel: null,
			}, this.report.writing || {});
		},
		c() {
			return Object.assign({
				comments_made: 0, likes_received: 0, likes_given: 0, followers: 0, posts_made: 0,
				tipping_given: { count: 0, total_cost: 0, top_item: '', top_book_name: '' },
				tipping_received: { count: 0, fans_count: 0, total_cost: 0 },
				shares: { count: 0, opens: 0 },
				achievements: { count: 0, items: [] },
			}, this.report.community || {});
		},
		f() {
			return Object.assign({
				tree_exp: 0, harvest_count: 0, redstone_earned: 0, redstone_spent: 0, redstone_balance: 0,
				steal: { stolen_count: 0, stolen_exp: 0, top_target: null, robbed_count: 0, top_raider: null },
			}, this.report.forest || {});
		},
		pages() {
			const list = [{ id: 'cover', kind: 'cover' }, { id: 'journey', kind: 'journey' }];
			if (this.r.books_touched > 0 || this.r.chapters_read > 0 || this.r.reading_seconds > 0) list.push({ id: 'reading', kind: 'reading' });
			if (this.r.top_genres && this.r.top_genres.length >= 2) list.push({ id: 'genres', kind: 'genres' });
			if (this.r.reading_color && this.r.cover_wall && this.r.cover_wall.length >= 2) list.push({ id: 'color', kind: 'color' });
			if (this.r.peak_slot && this.r.peak_slot.count > 0) list.push({ id: 'peaktime', kind: 'peaktime' });
			if (this.r.late_night && this.r.late_night.count > 0) list.push({ id: 'latenight', kind: 'latenight' });
			if (this.r.centos && this.r.centos.count > 0 && this.r.centos.highlights && this.r.centos.highlights.length > 0) list.push({ id: 'cento', kind: 'cento' });
			if (this.w.active_days > 0 || this.w.total_chars > 0 || this.w.chapters_published > 0) list.push({ id: 'writing', kind: 'writing' });
			if (this.w.calendar && this.w.calendar.length > 0) list.push({ id: 'calendar', kind: 'calendar' });
			if ((this.w.ranked_novels && this.w.ranked_novels.length > 0) || (this.c.achievements && this.c.achievements.count > 0)) list.push({ id: 'honors', kind: 'honors' });
			if (this.c.comments_made > 0 || this.c.likes_received > 0 || this.c.followers > 0 || this.c.posts_made > 0) list.push({ id: 'community', kind: 'community' });
			if (this.f.tree_exp > 0 || this.f.harvest_count > 0 || this.f.redstone_earned > 0 || this.f.redstone_spent > 0) list.push({ id: 'forest', kind: 'forest' });
			if (this.f.steal && (this.f.steal.stolen_count > 0 || this.f.steal.robbed_count > 0)) list.push({ id: 'secret', kind: 'secret' });
			if (this.r.top_book && this.r.top_book.name) list.push({ id: 'topbook', kind: 'topbook' });
			list.push({ id: 'summary', kind: 'summary' });
			return list;
		},
		currentKind() {
			const p = this.pages[this.index];
			return p ? p.kind : 'cover';
		},
		isLightScene() {
			return this.currentKind === 'peaktime' && this.r.peak_slot && this.r.peak_slot.period !== 'night';
		},
		isoCovers() {
			const wall = this.r.cover_wall || [];
			if (!wall.length) return [];
			const out = [];
			for (let i = 0; i < 9; i++) out.push(wall[i % wall.length]);
			return out;
		},
		monthMatrices() {
			const map = {};
			for (const d of this.w.calendar || []) map[d.date] = Math.max(1, Math.min(4, d.level || 1));
			const list = [];
			for (let m = 1; m <= 12; m++) {
				const daysInMonth = new Date(this.year, m, 0).getDate();
				const days = [];
				for (let d = 1; d <= daysInMonth; d++) {
					const key = `${this.year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
					days.push(map[key] || 0);
				}
				list.push({ month: m, days, chars: (this.w.monthly_chars && this.w.monthly_chars[m - 1]) || 0 });
			}
			return list;
		},
		topBookGlowStyle() {
			const c = this.r.top_book && this.r.top_book.dominant_color;
			if (!c) return null;
			return { background: `radial-gradient(circle, ${c}66 0%, rgba(232,168,73,0.18) 48%, transparent 72%)` };
		},
		topBookLeadCopy() {
			const tb = this.r.top_book;
			if (!tb) return '';
			if (tb.reading_seconds > 0) return this.$t('report.topbookStay', { time: this.fmtDuration(tb.reading_seconds) });
			if (tb.reason === 'comments' && tb.interactions > 0) return this.$t('report.topbookComments', { n: tb.interactions });
			if (tb.reason === 'tipping' && tb.interactions > 0) return this.$t('report.topbookTipping', { n: tb.interactions });
			if (tb.chapters_read > 0) return this.$t('report.topbookHistory', { n: tb.chapters_read });
			return '';
		},
		topBookFootCopy() {
			const tb = this.r.top_book;
			if (!tb) return '';
			if (tb.reading_seconds > 0 && tb.chapters_read > 0) return this.$t('report.topbookChapters', { n: tb.chapters_read });
			return '';
		},
		lateActionLabel() {
			const l = this.r.late_night && this.r.late_night.latest;
			if (!l) return '';
			const time = this.fmtDigitalTime(l.hour, l.minute);
			if (l.kind === 'writing') return this.$t('report.lateActionWrite', { time });
			if (l.kind === 'comment') return this.$t('report.lateActionComment', { time });
			return this.$t('report.lateActionRead', { time });
		},
		cardThemes() {
			const rc = (this.r.reading_color && this.r.reading_color.hex) || '#4fb091';
			return [
				{ id: 'night', labelKey: 'report.cardThemeNight', swatch: 'linear-gradient(135deg, #10201a, #e8a849)' },
				{ id: 'paper', labelKey: 'report.cardThemePaper', swatch: 'linear-gradient(135deg, #f7f1e3, #b8681f)' },
				{ id: 'aurora', labelKey: 'report.cardThemeAurora', swatch: `linear-gradient(135deg, #121a24, ${rc})` },
			];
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
		peakMonthChars() { return Math.max(0, ...(this.w.monthly_chars || [])); },
		peakMonth() { return (this.w.monthly_chars || []).indexOf(this.peakMonthChars); },
		maxHourCount() { return Math.max(1, ...(this.r.active_hours || [1])); },
	},
	watch: {
		index(next, old) {
			this.prevIndex = old;
			this.cutKey++;
			clearTimeout(this.cutTimer);
			this.cutTimer = setTimeout(() => { this.prevIndex = -1; }, 980);
			this.playPage(next);
		},
	},
	mounted() {
		this.reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
		this.counterNodes = new Map();
		this.bookArtifact = this.$el.querySelector('.book-artifact');
		this.preloadAssets();
		this.ambient = createAmbient(this.$refs.ambient, () => this.$el);
		this.ambient.resize();
		this.playPage(0);
		window.addEventListener('resize', this.onResize);
		window.addEventListener('keydown', this.onKey);
		this.loop = this.loop.bind(this);
		this.raf = requestAnimationFrame(this.loop);
	},
	beforeDestroy() {
		cancelAnimationFrame(this.raf);
		clearTimeout(this.cutTimer);
		window.removeEventListener('resize', this.onResize);
		window.removeEventListener('keydown', this.onKey);
		if (this.audio) {
			try {
				if (this.audio.bgm) {
					this.audio.bgm.pause();
					this.audio.bgm.removeAttribute('src');
					this.audio.bgm.load();
				}
				this.audio.ctx.close();
			} catch (e) {}
			this.audio = null;
		}
		if (this.counterNodes) this.counterNodes.clear();
	},
	methods: {
		preloadAssets() {
			const seen = new Set();
			Object.values(SCENE_ASSETS).forEach(rel => {
				if (seen.has(rel)) return;
				seen.add(rel);
				const img = new Image();
				img.decoding = 'async';
				img.src = new URL(rel, document.baseURI).href;
			});
		},
		sceneStateClass(i) {
			if (i === this.index) return 'is-active';
			const near = Math.abs(i - this.index) <= 1 || i === this.prevIndex;
			if (i < this.index) return near ? 'is-behind' : 'is-behind is-far';
			return near ? 'is-ahead' : 'is-ahead is-far';
		},
		sceneBgStyle(page) {
			let rel = SCENE_ASSETS[page.kind] || SCENE_ASSETS.cover;
			if (page.kind === 'peaktime' && this.r.peak_slot && this.r.peak_slot.period === 'night') {
				rel = 'assets/bg-midnight.jpg';
			}
			const url = new URL(rel, document.baseURI).href;
			return { backgroundImage: `url("${url}")` };
		},
		sceneTintStyle(page) {
			if (page.kind === 'color' && this.r.reading_color) {
				const c1 = this.r.reading_color.hex || '#4fb091';
				const c2 = this.r.reading_color.secondary_hex || '#243c4c';
				return {
					background: `linear-gradient(165deg, ${c1}cc 0%, ${c2}d8 52%, rgba(10,16,24,0.92) 100%)`,
					opacity: 0.88,
				};
			}
			return null;
		},
		onRootPointer(e) {
			if (this.reducedMotion || this.currentKind !== 'topbook' || e.pointerType === 'touch') return;
			if (!this.bookArtifact || !this.bookArtifact.isConnected) this.bookArtifact = this.$el.querySelector('.book-artifact');
			if (!this.bookArtifact) return;
			const rect = this.$el.getBoundingClientRect();
			if (!rect.width || !rect.height) return;
			const px = (e.clientX - rect.left) / rect.width - 0.5;
			const py = (e.clientY - rect.top) / rect.height - 0.5;
			const rx = (-6 + py * -10).toFixed(2);
			const ry = (-14 + px * 16).toFixed(2);
			this.bookArtifact.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(-3deg)`;
		},
		boardName(b) {
			const key = 'report.boards.' + b;
			return this.$te(key) ? this.$t(key) : b;
		},
		isHotHour(hi) {
			if (!this.r.peak_slot) return false;
			const s = this.r.peak_slot.start_hour;
			return hi === s || hi === (s + 1) % 24;
		},
		hourTickHeight(v) {
			return Math.max(14, Math.round(((Number(v) || 0) / this.maxHourCount) * 100)) + '%';
		},
		fmtSlotHour(h) {
			return String(Number(h) || 0).padStart(2, '0') + ':00';
		},
		fmtDigitalTime(h, m) {
			return String(Number(h) || 0).padStart(2, '0') + ':' + String(Number(m) || 0).padStart(2, '0');
		},
		selectMonth(mi, chars) {
			this.selectedMonth = mi;
			this.calDetail = `${this.$t('report.monthUnit', { m: mi + 1 })} · ${this.fmtChars(chars)}${this.$t('report.charSuffix')}`;
		},
		/* ---------- 导航（零内部滚动，全屏手势响应） ---------- */
		start() {
			if (this.opening) return;
			this.opening = true;
			this.started = true;
			this.initAudio();
			setTimeout(() => {
				this.opening = false;
				this.go(1);
			}, this.reducedMotion ? 0 : 160);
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
		onTouchStart(e) {
			if (!e.changedTouches || !e.changedTouches[0]) return;
			this.touchY = e.changedTouches[0].clientY;
			this.touchTime = performance.now();
			this.dragging = false;
			this.dragScene = e.currentTarget.querySelector('.scene.is-active');
		},
		onTouchMove(e) {
			if (this.touchY == null || !e.touches || !e.touches[0]) return;
			e.preventDefault();
			const dy = e.touches[0].clientY - this.touchY;
			if (Math.abs(dy) < 5) return;
			if (!this.dragging) {
				this.dragging = true;
				if (this.dragScene) this.dragScene.classList.add('dragging');
			}
			const atStart = this.index === 0 && dy > 0;
			const atEnd = (this.index === this.pages.length - 1 || !this.started) && dy < 0;
			const damp = (atStart || atEnd) ? 0.16 : 0.45;
			const offset = Math.max(-130, Math.min(130, dy * damp));
			if (!this.dragScene) return;
			const y = offset * 0.48;
			const z = -Math.abs(offset) * 0.45;
			const scale = (1 - Math.abs(offset) * 0.0004).toFixed(4);
			this.dragScene.style.transform = `translate3d(0, ${y.toFixed(1)}px, ${z.toFixed(1)}px) scale(${scale})`;
		},
		onTouchEnd(e) {
			if (this.touchY == null) return;
			const dy = this.touchY - e.changedTouches[0].clientY;
			const dt = Math.max(1, performance.now() - this.touchTime);
			this.touchY = null;
			this.dragging = false;
			if (this.dragScene) {
				this.dragScene.classList.remove('dragging');
				this.dragScene.style.transform = '';
				this.dragScene = null;
			}
			const fast = Math.abs(dy) > 26 && dt < 240;
			if (dy > 48 || (fast && dy > 0)) this.next();
			else if (dy < -48 || (fast && dy < 0)) this.prev();
		},
		onTouchCancel() {
			this.touchY = null;
			this.dragging = false;
			if (this.dragScene) {
				this.dragScene.classList.remove('dragging');
				this.dragScene.style.transform = '';
				this.dragScene = null;
			}
		},
		onWheel(e) {
			e.preventDefault();
			const now = Date.now();
			if (now - this.wheelLock < 680) return;
			if (Math.abs(e.deltaY) < 18) return;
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
		setCounter(key, value) {
			let nodes = this.counterNodes.get(key);
			if (!nodes || !nodes.length || !nodes[0].isConnected) {
				nodes = this.$el.querySelectorAll(`[data-counter="${key}"]`);
				this.counterNodes.set(key, nodes);
			}
			const text = key === 'total_chars' ? this.fmtChars(value) : String(value);
			for (const node of nodes) if (node.textContent !== text) node.textContent = text;
		},
		playPage(i) {
			const page = this.pages[i];
			if (!page) return;
			let accentHex = null;
			if (page.kind === 'color' && this.r.reading_color) accentHex = this.r.reading_color.hex;
			else if (page.kind === 'topbook' && this.r.top_book && this.r.top_book.dominant_color) accentHex = this.r.top_book.dominant_color;
			if (this.ambient) this.ambient.setMode(page.kind === 'genres' ? 'color' : page.kind, accentHex);

			const specs = {
				journey: [['days_registered', this.report.user && this.report.user.days_registered ? this.report.user.days_registered : 0]],
				reading: [['books_touched', this.r.books_touched]],
				cento: [['cento_count', this.r.centos.count]],
				writing: [['total_chars', this.w.total_chars]],
				community: [['comments_made', this.c.comments_made], ['likes_received', this.c.likes_received], ['followers', this.c.followers], ['posts_made', this.c.posts_made]],
				forest: [['tree_exp', this.f.tree_exp]],
				secret: [['stolen_count', this.f.steal.stolen_count]],
			}[page.kind] || [];
			const now = performance.now();
			for (const [key, to] of specs) {
				this.tweens = this.tweens.filter(t => t.key !== key);
				if (this.reducedMotion) {
					this.$nextTick(() => this.setCounter(key, to));
					continue;
				}
				this.setCounter(key, 0);
				if (to > 0) this.tweens.push({ key, from: 0, to, start: now + 240, dur: 1200 });
			}
		},
		onResize() { if (this.ambient) this.ambient.resize(); },
		loop(t) {
			this.raf = requestAnimationFrame(this.loop);
			if (this.ambient) this.ambient.render(t, this.reducedMotion);
			if (this.tweens.length) {
				const now = performance.now();
				this.tweens = this.tweens.filter(tw => {
					if (now < tw.start) return true;
					const p = Math.min(1, (now - tw.start) / tw.dur);
					const eased = 1 - Math.pow(1 - p, 3);
					this.setCounter(tw.key, Math.round(tw.from + (tw.to - tw.from) * eased));
					return p < 1;
				});
			}
		},
		/* ---------- 声音（保持完全不变） ---------- */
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
		/* ---------- 年度四格海报 ---------- */
		proxyAvatar(url) {
			return new URL('api/avatar?url=' + encodeURIComponent(url), document.baseURI).href;
		},
		coverError(event, url) {
			const img = event.target;
			if (!img.dataset.retried) {
				img.dataset.retried = '1';
				setTimeout(() => { img.src = this.proxyAvatar(url) + '&retry=1'; }, 600);
				return;
			}
			this.$set(this.brokenCovers, url, true);
		},
		loadImage(url) {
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
				const [avatar, topCover] = await Promise.all([
					this.loadImage(this.report.user && this.report.user.avatar_url),
					this.loadImage(this.r.top_book && this.r.top_book.pic_url),
				]);
				this.cachedAvatarImg = avatar;
				this.cachedTopBookImg = topCover;
				this.shareCard = this.renderCard(this.cardTheme);
			} catch (e) {
				try { this.shareCard = this.renderCard(this.cardTheme); }
				catch (e2) { this.toast(this.$t('report.cardFailed')); }
			}
			this.shareBusy = false;
		},
		switchCardTheme(theme) {
			this.cardTheme = theme;
			try { this.shareCard = this.renderCard(theme); } catch (e) {}
		},
		renderCard(theme) {
			const rc = this.r.reading_color;
			const colorName = rc && rc.name_key ? this.$t('colorNames.' + rc.name_key + '.name') : '';
			const quote = this.r.centos && this.r.centos.highlights && this.r.centos.highlights[0]
				? this.r.centos.highlights[0].text : '';
			return renderShareCard({
				theme: theme || this.cardTheme,
				year: this.year,
				userName: this.userName,
				userInitial: this.userInitial,
				avatar: this.cachedAvatarImg,
				topBookCover: this.cachedTopBookImg,
				topBookName: this.r.top_book ? this.r.top_book.name : '',
				readingColor: rc,
				readingColorName: colorName,
				highlightQuote: quote,
				personaTitle: this.$t('persona.' + this.persona.key + '.title'),
				personaSubtitle: this.$t('persona.' + this.persona.key + '.subtitle'),
				stats: [
					[this.fmtDuration(this.r.reading_seconds), this.$t('report.readingTime')],
					[String(this.r.books_touched), this.$t('report.booksShort')],
					[this.fmtChars(this.w.total_chars), this.$t('report.charsShort')],
					[String(this.w.active_days), this.$t('report.daysShort')],
					[String(this.c.likes_received), this.$t('report.likesShort')],
					[String(this.c.followers), this.$t('report.followersShort')],
				],
				cardKicker: 'miniapps.loghome.ink',
				cardBrand: this.$t('report.cardBrand'),
				cardFooter: this.$t('report.cardFooter'),
				tileLabels: {
					book: this.$t('report.cardTileBook'),
					color: this.$t('report.cardTileColor'),
					persona: this.$t('report.cardTilePersona'),
					quote: this.$t('report.cardTileQuote'),
				},
			});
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
	},
};
</script>

<style lang="scss">
$serif: "Songti SC", "STSong", "Noto Serif SC", Georgia, "SimSun", serif;
$sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;

/* ==========================================================================
   全局零滚动画幅与电影层
   ========================================================================== */
.report-root {
	position: fixed;
	inset: 0;
	width: 100%;
	height: 100%;
	overflow: hidden !important;
	background: #080d14;
	color: #f4ece0;
	user-select: none;
	-webkit-user-select: none;
	touch-action: none;
	font-family: $sans;
	p, h1, h2, h3 { margin: 0; }
}
.ambient {
	position: absolute;
	inset: 0;
	z-index: 4;
	pointer-events: none;
}
.film-grain {
	position: absolute;
	inset: 0;
	z-index: 5;
	pointer-events: none;
	opacity: 0.032;
	background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}
.camera-flare {
	position: absolute;
	inset: -15%;
	z-index: 6;
	pointer-events: none;
	background: radial-gradient(60% 24% at 50% 48%, rgba(255, 224, 166, 0.34) 0%, rgba(120, 200, 230, 0.12) 45%, transparent 80%);
	mix-blend-mode: screen;
	animation: anamorphicFlare 0.85s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}
@keyframes anamorphicFlare {
	0% { opacity: 0; transform: scaleX(0.6) scaleY(0.8); }
	26% { opacity: 0.75; transform: scaleX(1.15) scaleY(1); }
	100% { opacity: 0; transform: scaleX(1.35) scaleY(1.05); }
}

/* 底部极细故事条 */
.story-bar {
	position: absolute;
	bottom: calc(8px + var(--loghome-safe-bottom, 0px));
	left: 50%;
	transform: translateX(-50%);
	width: calc(100% - 28px);
	max-width: 500px;
	z-index: 12;
	display: flex;
	gap: 4px;
}
.story-seg {
	flex: 1;
	height: 18px;
	padding: 8px 0;
	border: none;
	background: transparent;
	cursor: pointer;
	display: flex;
	align-items: center;
	.story-fill {
		display: block;
		width: 100%;
		height: 2px;
		border-radius: 99px;
		background: rgba(255, 255, 255, 0.24);
		position: relative;
		overflow: hidden;
		&::after {
			content: "";
			position: absolute;
			inset: 0;
			background: #fff7e8;
			transform-origin: left center;
			transform: scaleX(0);
			transition: transform 0.5s cubic-bezier(0.22, 1, 0.36, 1);
		}
	}
	&.done .story-fill::after { transform: scaleX(1); opacity: 0.7; }
	&.active .story-fill::after { transform: scaleX(1); }
}

/* 极简底栏 */
.topbar {
	position: absolute;
	bottom: calc(14px + var(--loghome-safe-bottom, 0px));
	left: 50%;
	transform: translateX(-50%);
	width: 100%;
	max-width: 520px;
	z-index: 11;
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 0 20px;
	box-sizing: border-box;
	transition: bottom 0.45s cubic-bezier(0.22, 1, 0.36, 1), color 0.5s ease;
	&.shifted { bottom: calc(32px + var(--loghome-safe-bottom, 0px)); }
	&.ink-dark {
		.brand { color: rgba(48, 26, 12, 0.8); }
		.brand-mark { border-color: #7c3b16; }
		.sound-btn { color: #5e2a0c; border-color: rgba(94, 42, 12, 0.32); background: rgba(255, 246, 228, 0.32); }
	}
}
.brand {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 12px;
	letter-spacing: 1.5px;
	color: rgba(244, 236, 224, 0.76);
}
.brand-mark {
	width: 11px;
	height: 11px;
	border-radius: 50%;
	border: 1.5px solid #f0b85a;
}
.sound-btn {
	width: 32px;
	height: 32px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	border: 1px solid rgba(255, 255, 255, 0.28);
	background: rgba(10, 16, 24, 0.34);
	backdrop-filter: blur(8px);
	-webkit-backdrop-filter: blur(8px);
	color: #f6e7cb;
	cursor: pointer;
	transition: transform 0.2s, background 0.3s, color 0.3s;
	&:active { transform: scale(0.9); }
	&.off { opacity: 0.65; }
}
.sound-bars {
	display: flex;
	align-items: flex-end;
	gap: 2.5px;
	height: 12px;
	i { display: block; width: 2px; height: 4px; border-radius: 99px; background: currentColor; }
	i:nth-child(2) { height: 9px; }
	i:nth-child(3) { height: 6px; }
}
.sound-btn.playing .sound-bars {
	i { animation: eqWave 1.1s ease-in-out infinite; }
	i:nth-child(2) { animation-delay: 0.2s; }
	i:nth-child(3) { animation-delay: 0.42s; }
}
@keyframes eqWave { 0%, 100% { height: 3px; } 50% { height: 12px; } }

/* ==========================================================================
   电影级 Z 轴景深摄影机切换系统
   ========================================================================== */
.camera-viewport {
	position: absolute;
	inset: 0;
	z-index: 2;
	perspective: 1100px;
	overflow: hidden !important;
}
.scene {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	overflow: hidden !important;
	transform-style: preserve-3d;
	transition:
		opacity 0.86s cubic-bezier(0.16, 1, 0.3, 1),
		transform 0.96s cubic-bezier(0.16, 1, 0.3, 1),
		filter 0.72s ease;

	&.is-active {
		opacity: 1;
		z-index: 3;
		pointer-events: auto;
		transform: translate3d(0, 0, 0) scale(1);
		filter: blur(0px);
	}
	&.is-behind {
		opacity: 0;
		z-index: 2;
		pointer-events: none;
		transform: translate3d(0, -5%, 130px) scale(1.12);
		filter: blur(6px);
	}
	&.is-ahead {
		opacity: 0;
		z-index: 1;
		pointer-events: none;
		transform: translate3d(0, 6%, -130px) scale(0.9);
		filter: blur(6px);
	}
	&.is-far {
		visibility: hidden;
		transition: none;
	}
	&.dragging {
		transition: none;
	}
}
.scene:not(.is-far) { will-change: transform, opacity, filter; }
.scene.is-far { will-change: auto; }

/* Plane 0: 全画幅背景插画 + 4 种交替 Ken Burns 镜头推拉摇移 */
.scene-bg {
	position: absolute;
	inset: -3%;
	background-size: cover;
	background-position: center center;
	background-repeat: no-repeat;
	transform: scale(1.06);
}
.scene.is-active .scene-bg { will-change: transform; }
.scene.is-active.kb-0 .scene-bg { animation: kbZoomIn 15s ease-out forwards; }
.scene.is-active.kb-1 .scene-bg { animation: kbPanUp 15s ease-out forwards; }
.scene.is-active.kb-2 .scene-bg { animation: kbPanLeft 15s ease-out forwards; }
.scene.is-active.kb-3 .scene-bg { animation: kbZoomOut 15s ease-out forwards; }

@keyframes kbZoomIn {
	from { transform: scale(1.02) translate3d(0, 0, 0); }
	to { transform: scale(1.12) translate3d(-1.2%, -1%, 0); }
}
@keyframes kbPanUp {
	from { transform: scale(1.08) translate3d(0, 1.8%, 0); }
	to { transform: scale(1.12) translate3d(0, -1.8%, 0); }
}
@keyframes kbPanLeft {
	from { transform: scale(1.08) translate3d(1.6%, -0.6%, 0); }
	to { transform: scale(1.12) translate3d(-1.6%, 0.8%, 0); }
}
@keyframes kbZoomOut {
	from { transform: scale(1.13) translate3d(-1%, 0.8%, 0); }
	to { transform: scale(1.03) translate3d(0.6%, -0.6%, 0); }
}

.scene-tint {
	position: absolute;
	inset: 0;
	pointer-events: none;
	opacity: 0;
	transition: opacity 0.8s ease;
}
/* 按场景定制的柔和暗角/渐晕遮罩，既保证画面通透又确保文字清晰 */
.scene-scrim {
	position: absolute;
	inset: 0;
	pointer-events: none;
	background: linear-gradient(180deg, rgba(6, 11, 18, 0.42) 0%, rgba(6, 11, 18, 0.16) 46%, rgba(6, 11, 18, 0.58) 100%);
}
.sc-cover .scene-scrim {
	background: linear-gradient(180deg, rgba(7, 13, 22, 0.46) 0%, rgba(7, 13, 22, 0.12) 52%, rgba(7, 13, 22, 0.68) 100%);
}
.sc-peaktime:not(.period-night) .scene-scrim {
	background: linear-gradient(180deg, rgba(255, 226, 172, 0.12) 0%, transparent 55%, rgba(28, 16, 10, 0.36) 100%);
}
.sc-latenight .scene-scrim {
	background: linear-gradient(180deg, transparent 0%, transparent 44%, rgba(4, 7, 14, 0.82) 72%, rgba(4, 7, 14, 0.94) 100%);
}
.sc-writing .scene-scrim {
	background: linear-gradient(180deg, rgba(10, 8, 6, 0.65) 0%, rgba(10, 8, 6, 0.32) 58%, transparent 100%);
}

/* 中景层视差过渡 */
.scene-mid {
	transition: transform 1.05s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.9s ease;
}
.scene:not(.is-active) .scene-mid {
	opacity: 0;
	transform: translate3d(0, 32px, -50px) scale(0.95);
}

/* 电影变焦入场动画（Rack Focus Reveal） */
.cine, .cine-left, .cine-right, .cine-zoom {
	opacity: 0;
	filter: blur(7px);
	transition:
		opacity 0.78s ease,
		filter 0.78s ease,
		transform 0.88s cubic-bezier(0.16, 1, 0.3, 1);
}
.cine { transform: translate3d(0, 20px, 0); }
.cine-left { transform: translate3d(-22px, 10px, 0); }
.cine-right { transform: translate3d(22px, 10px, 0); }
.cine-zoom { transform: scale(0.9); }

.scene.is-active {
	.cine, .cine-left, .cine-right, .cine-zoom {
		opacity: 1;
		filter: blur(0px);
		transform: translate3d(0, 0, 0) scale(1);
	}
	.d1 { transition-delay: 0.1s; }
	.d2 { transition-delay: 0.2s; }
	.d3 { transition-delay: 0.32s; }
	.d4 { transition-delay: 0.44s; }
	.d5 { transition-delay: 0.56s; }
}

/* 通用单屏舞台容器（严格无滚动、自适应全尺寸屏幕） */
.stage {
	position: relative;
	z-index: 2;
	width: 100%;
	max-width: 500px;
	height: 100%;
	margin: 0 auto;
	padding: calc(58px + var(--loghome-safe-top, 0px)) 28px calc(88px + var(--loghome-safe-bottom, 0px));
	box-sizing: border-box;
	overflow: hidden !important;
	display: flex;
	flex-direction: column;
}

.giant-num, .amber-num, .emerald-num, .hero-inline, .echo-num {
	font-variant-numeric: tabular-nums;
}

/* ==========================================================================
   0. 封面：海报大片左对齐排版 + 右下角橘红启动圆钮
   ========================================================================== */
.stage-cover {
	justify-content: space-between;
}
.cover-top {
	display: flex;
	justify-content: flex-end;
	padding-top: 4px;
}
.user-chip {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	padding: 4px 12px 4px 4px;
	border-radius: 999px;
	background: rgba(10, 18, 28, 0.38);
	backdrop-filter: blur(8px);
	-webkit-backdrop-filter: blur(8px);
	border: 1px solid rgba(255, 255, 255, 0.16);
}
.chip-avatar {
	width: 24px;
	height: 24px;
	border-radius: 50%;
	object-fit: cover;
	&.fallback {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: rgba(232, 168, 73, 0.25);
		color: #f6cf86;
		font-size: 12px;
		font-weight: 700;
	}
}
.chip-name {
	font-size: 12px;
	color: rgba(244, 236, 224, 0.9);
}
.cover-poster {
	margin: auto 0;
	text-align: left;
}
.poster-script {
	font-family: $serif;
	font-size: clamp(30px, 8.8vw, 42px);
	font-weight: 700;
	line-height: 1.28;
	letter-spacing: 2px;
	color: #fff8eb;
	text-shadow: 0 8px 32px rgba(0, 0, 0, 0.45);
	&.indent {
		padding-left: clamp(28px, 9vw, 48px);
		margin-top: 4px;
		color: #f7d288;
	}
}
.poster-sub {
	margin-top: 16px;
	font-size: 13px;
	letter-spacing: 1.5px;
	color: rgba(244, 236, 224, 0.76);
}
.cover-bottom {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 16px;
	padding-bottom: 6px;
}
.cover-title-block {
	text-align: left;
}
.cover-year-num {
	display: block;
	font-family: $serif;
	font-size: clamp(38px, 11vw, 52px);
	font-weight: 700;
	line-height: 0.95;
	color: #f7d288;
}
.cover-main-title {
	font-size: clamp(24px, 7vw, 32px);
	font-weight: 800;
	letter-spacing: 3px;
	color: #ffffff;
	margin-top: 4px;
}
.cover-bgm {
	font-size: 11px;
	color: rgba(244, 236, 224, 0.56);
	margin-top: 10px;
}
.launch-orb {
	border: none;
	background: transparent;
	padding: 0;
	cursor: pointer;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	color: #fff8eb;
	&:active .orb-circle { transform: scale(0.92); }
}
.orb-circle {
	width: 58px;
	height: 58px;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	background: linear-gradient(135deg, #ff7a3d 0%, #e84d2a 100%);
	box-shadow: 0 10px 28px rgba(232, 77, 42, 0.52), 0 0 0 6px rgba(255, 122, 61, 0.16);
	color: #ffffff;
	transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
	animation: orbPulse 2.6s ease-in-out infinite;
}
@keyframes orbPulse {
	0%, 100% { box-shadow: 0 10px 28px rgba(232, 77, 42, 0.48), 0 0 0 5px rgba(255, 122, 61, 0.14); }
	50% { box-shadow: 0 12px 34px rgba(232, 77, 42, 0.7), 0 0 0 10px rgba(255, 122, 61, 0.24); }
}
.orb-label {
	font-size: 12px;
	letter-spacing: 1px;
	color: rgba(255, 248, 235, 0.86);
}

/* ==========================================================================
   1. 相遇：3D 悬浮透视层 + 居中诗意对话（参考 00:23）
   ========================================================================== */
.stage-journey {
	justify-content: space-between;
	align-items: center;
	text-align: center;
}
.spatial-plane {
	width: 74%;
	height: clamp(54px, 9vh, 84px);
	background: linear-gradient(135deg, rgba(142, 201, 106, 0.16), rgba(109, 187, 214, 0.08));
	border: 1px solid rgba(255, 255, 255, 0.18);
	box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
	&.plane-top {
		transform: perspective(500px) rotateX(62deg) rotateZ(-14deg);
	}
	&.plane-bottom {
		transform: perspective(500px) rotateX(62deg) rotateZ(14deg);
		background: linear-gradient(135deg, rgba(232, 168, 73, 0.18), rgba(142, 201, 106, 0.08));
	}
}
.journey-prose {
	margin: auto 0;
}
.prose-date {
	font-family: $serif;
	font-size: clamp(22px, 6.2vw, 28px);
	font-weight: 700;
	color: #fff8eb;
	letter-spacing: 1px;
}
.prose-line {
	font-size: clamp(17px, 4.8vw, 21px);
	font-weight: 600;
	color: #f4ece0;
	margin-top: 8px;
}
.prose-gap { height: clamp(24px, 4.5vh, 42px); }
.prose-muted {
	font-size: 15px;
	color: rgba(244, 236, 224, 0.72);
}
.prose-hero {
	margin-top: 6px;
	display: flex;
	align-items: baseline;
	justify-content: center;
	gap: 8px;
}
.hero-inline {
	font-family: $serif;
	font-size: clamp(54px, 15vw, 76px);
	font-weight: 700;
	line-height: 1.05;
	color: #f7d288;
	text-shadow: 0 8px 32px rgba(232, 168, 73, 0.35);
}
.hero-unit {
	font-size: 18px;
	color: rgba(244, 236, 224, 0.85);
}
.prose-whisper {
	margin-top: 16px;
	font-size: 14px;
	letter-spacing: 1.5px;
	color: #a8e488;
}

/* ==========================================================================
   2. 阅读：左上杂志排版 + 右下 3D 等轴测封面流（参考 00:32）
   ========================================================================== */
.stage-reading {
	justify-content: space-between;
}
.reading-editorial {
	position: relative;
	z-index: 3;
	text-align: left;
	padding-top: clamp(8px, 2vh, 22px);
}
.ed-lead {
	font-size: 16px;
	color: rgba(244, 236, 224, 0.82);
	letter-spacing: 1px;
}
.ed-giant {
	display: flex;
	align-items: baseline;
	gap: 8px;
	margin: 4px 0 12px;
}
.giant-num {
	font-family: $serif;
	font-size: clamp(52px, 14.5vw, 72px);
	font-weight: 700;
	line-height: 1;
	color: #fff8eb;
}
.giant-unit {
	font-size: 17px;
	color: rgba(244, 236, 224, 0.82);
}
.ed-detail {
	font-size: 15px;
	line-height: 1.75;
	color: rgba(244, 236, 224, 0.88);
}
.ed-highlight {
	margin-top: 6px;
	font-size: 14px;
	color: #9be5ff;
	letter-spacing: 0.5px;
}
.iso-gallery {
	position: absolute;
	right: -14%;
	bottom: 11%;
	width: 92%;
	z-index: 1;
	pointer-events: none;
	opacity: 0.86;
}
.iso-track {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 10px;
	transform: perspective(860px) rotateX(44deg) rotateZ(-28deg);
	animation: isoFloat 14s ease-in-out infinite alternate;
}
@keyframes isoFloat {
	from { transform: perspective(860px) rotateX(44deg) rotateZ(-28deg) translate3d(0, 0, 0); }
	to { transform: perspective(860px) rotateX(44deg) rotateZ(-28deg) translate3d(-10px, -14px, 0); }
}
.iso-card {
	aspect-ratio: 3 / 4;
	border-radius: 8px;
	overflow: hidden;
	box-shadow: -10px 14px 28px rgba(0, 0, 0, 0.55);
	display: flex;
	align-items: center;
	justify-content: center;
	img { width: 100%; height: 100%; object-fit: cover; display: block; }
	span { font-family: $serif; font-size: 24px; color: rgba(255, 255, 255, 0.7); }
}
.reading-foot {
	position: relative;
	z-index: 3;
	text-align: right;
	font-size: 14px;
	line-height: 1.7;
	color: #fff8eb;
	text-shadow: 0 2px 14px rgba(0, 0, 0, 0.75);
	.muted { font-size: 12px; color: rgba(244, 236, 224, 0.72); }
}

/* ==========================================================================
   3. 阅读风向：斜向光束海报排版（参考 00:55）
   ========================================================================== */
.stage-genres {
	justify-content: space-between;
}
.aurora-beam {
	position: absolute;
	inset: -20%;
	pointer-events: none;
	background: linear-gradient(125deg,
		transparent 18%,
		rgba(232, 110, 88, 0.34) 36%,
		rgba(245, 200, 118, 0.44) 48%,
		rgba(130, 210, 235, 0.38) 60%,
		transparent 78%);
	filter: blur(22px);
}
.genres-corner-title {
	text-align: left;
	font-size: 16px;
	font-weight: 600;
	color: rgba(255, 248, 235, 0.9);
	letter-spacing: 1px;
}
.diagonal-stack {
	position: relative;
	z-index: 2;
	margin: auto 0;
	padding-left: 14%;
	transform: rotate(-16deg);
	display: flex;
	flex-direction: column;
	gap: clamp(8px, 1.8vh, 16px);
}
.diag-item {
	display: flex;
	align-items: baseline;
	gap: 12px;
	text-shadow: 0 6px 24px rgba(0, 0, 0, 0.38);
	&.dg-0 { .diag-name { font-size: clamp(24px, 7vw, 32px); } .diag-pct { font-size: clamp(38px, 11vw, 52px); color: #fff8e7; } }
	&.dg-1 { padding-left: 16px; .diag-name { font-size: clamp(21px, 6vw, 27px); } .diag-pct { font-size: clamp(32px, 9.2vw, 42px); color: #ffe0a3; } }
	&.dg-2 { padding-left: 28px; opacity: 0.92; .diag-name { font-size: 18px; } .diag-pct { font-size: 28px; } }
	&.dg-3 { padding-left: 38px; opacity: 0.82; .diag-name { font-size: 16px; } .diag-pct { font-size: 24px; } }
	&.dg-4 { padding-left: 48px; opacity: 0.72; .diag-name { font-size: 15px; } .diag-pct { font-size: 20px; } }
}
.diag-name {
	font-weight: 700;
	color: #ffffff;
}
.diag-pct {
	font-family: $serif;
	font-weight: 700;
	line-height: 1;
	color: rgba(255, 255, 255, 0.92);
	small { font-size: 0.58em; margin-left: 2px; }
}
.genres-whisper {
	text-align: right;
	font-size: 13px;
	color: rgba(255, 248, 235, 0.8);
}

/* ==========================================================================
   4. 年度阅读色彩：圆泡封面云 + 左下色彩宣言（参考 01:13）
   ========================================================================== */
.stage-color {
	justify-content: space-between;
}
.bubble-cloud {
	position: relative;
	width: 100%;
	height: 46%;
	margin-top: 6px;
}
.cover-bubble {
	position: absolute;
	width: clamp(54px, 15vw, 72px);
	height: clamp(54px, 15vw, 72px);
	border-radius: 50%;
	overflow: hidden;
	border: 1.5px solid rgba(255, 255, 255, 0.35);
	box-shadow: 0 10px 26px rgba(0, 0, 0, 0.32);
	display: flex;
	align-items: center;
	justify-content: center;
	animation: bubbleBob 6s ease-in-out infinite;
	img { width: 100%; height: 100%; object-fit: cover; }
	span { font-family: $serif; font-size: 20px; color: rgba(255, 255, 255, 0.85); }

	&.b-0 { top: 4%; left: 6%; }
	&.b-1 { top: 2%; left: 38%; width: clamp(64px, 18vw, 84px); height: clamp(64px, 18vw, 84px); animation-delay: 0.6s; }
	&.b-2 { top: 8%; right: 6%; animation-delay: 1.2s; }
	&.b-3 { top: 38%; left: 16%; animation-delay: 1.8s; }
	&.b-4 { top: 36%; left: 52%; width: clamp(60px, 16.5vw, 78px); height: clamp(60px, 16.5vw, 78px); animation-delay: 0.9s; }
	&.b-5 { top: 44%; right: 4%; width: 50px; height: 50px; animation-delay: 2.1s; }
	&.b-6 { top: 68%; left: 4%; width: 48px; height: 48px; animation-delay: 1.5s; }
	&.b-7 { top: 70%; left: 36%; width: 54px; height: 54px; animation-delay: 2.5s; }
	&.b-8 { top: 68%; right: 18%; width: 52px; height: 52px; animation-delay: 0.4s; }
}
@keyframes bubbleBob {
	0%, 100% { transform: translateY(0); }
	50% { transform: translateY(-7px); }
}
.color-statement {
	text-align: left;
	padding-bottom: 10px;
}
.color-title-row {
	display: flex;
	align-items: center;
	gap: 12px;
	flex-wrap: wrap;
}
.color-big-name {
	font-family: $serif;
	font-size: clamp(38px, 11vw, 52px);
	font-weight: 700;
	color: #ffffff;
	letter-spacing: 3px;
}
.color-chip {
	padding: 4px 12px;
	border-radius: 999px;
	font-family: $serif;
	font-size: 12px;
	letter-spacing: 1.5px;
	color: #ffffff;
	border: 1px solid rgba(255, 255, 255, 0.45);
	box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
}
.color-lead {
	font-size: 18px;
	font-weight: 600;
	color: rgba(255, 255, 255, 0.94);
	margin-top: 8px;
}
.color-desc {
	font-size: 14px;
	line-height: 1.7;
	color: rgba(255, 255, 255, 0.84);
	margin-top: 14px;
}
.color-meta {
	font-size: 12px;
	color: rgba(255, 255, 255, 0.62);
	margin-top: 10px;
}

/* ==========================================================================
   5. 活跃时辰：字在落日晴海中（参考 01:44）
   ========================================================================== */
.stage-peaktime {
	justify-content: space-between;
	align-items: center;
	text-align: center;
	&.dark-ink {
		.sun-headline { color: #5b250c; }
		.sun-clock { color: #451905; text-shadow: 0 2px 20px rgba(255, 245, 210, 0.65); }
		.sun-sub { color: #6e3112; }
		.pulse-tick { background: rgba(91, 37, 12, 0.28); &.hot { background: #5b250c; } }
	}
}
.sun-typography {
	margin-top: clamp(36px, 10vh, 92px);
}
.sun-headline {
	font-size: clamp(20px, 5.8vw, 26px);
	font-weight: 800;
	letter-spacing: 1.5px;
	color: #fff6e5;
}
.sun-clock {
	font-family: $serif;
	font-size: clamp(34px, 9.8vw, 46px);
	font-weight: 700;
	letter-spacing: 2px;
	margin: 8px 0 6px;
	color: #ffffff;
}
.sun-sub {
	font-size: 15px;
	font-weight: 600;
	color: rgba(255, 246, 229, 0.88);
}
.horizon-pulse {
	width: 78%;
	height: 36px;
	display: flex;
	align-items: flex-end;
	justify-content: center;
	gap: 4px;
	margin: auto 0 18px;
}
.pulse-tick {
	flex: 1;
	border-radius: 99px;
	background: rgba(255, 248, 235, 0.34);
	&.hot { background: #fff8eb; }
}
.sun-poem {
	font-size: 13px;
	line-height: 1.8;
	max-width: 280px;
	color: #fff7e8;
	text-shadow: 0 2px 14px rgba(0, 0, 0, 0.65);
	padding-bottom: clamp(28px, 6vh, 52px);
}

/* ==========================================================================
   6. 深夜：猫窗留白 + 左右错落对话（参考 01:49）
   ========================================================================== */
.stage-latenight {
	justify-content: space-between;
}
.window-clock-wrap {
	display: flex;
	justify-content: flex-end;
	padding-top: 8px;
}
.led-clock {
	padding: 4px 12px;
	border-radius: 6px;
	background: rgba(6, 11, 22, 0.72);
	border: 1px solid rgba(176, 198, 255, 0.32);
	font-family: "Courier New", monospace;
	font-size: 18px;
	font-weight: 700;
	letter-spacing: 3px;
	color: #dce6ff;
	box-shadow: 0 0 18px rgba(145, 175, 255, 0.25);
}
.midnight-dialogue {
	margin-top: auto;
	display: flex;
	flex-direction: column;
	gap: clamp(16px, 3vh, 26px);
	padding-bottom: 10px;
}
.mid-left {
	text-align: left;
}
.mid-date {
	font-family: $serif;
	font-size: clamp(26px, 7.5vw, 34px);
	font-weight: 700;
	color: #ffffff;
}
.mid-wake {
	font-size: clamp(20px, 5.6vw, 25px);
	font-weight: 700;
	color: #e4ecff;
	margin-top: 4px;
}
.mid-right {
	text-align: right;
}
.mid-action {
	font-size: 15px;
	color: #b5c7ff;
}
.mid-book {
	font-family: $serif;
	font-size: clamp(18px, 5.2vw, 23px);
	font-weight: 700;
	color: #fff8eb;
	margin-top: 4px;
}
.mid-count {
	text-align: left;
	font-size: 13px;
	color: rgba(196, 210, 240, 0.68);
}

/* ==========================================================================
   7. 心动书摘：无框漂浮电影台词（参考 00:46）
   ========================================================================== */
.stage-cento {
	justify-content: space-between;
}
.cento-header {
	text-align: left;
}
.cento-lead {
	font-size: 15px;
	color: rgba(244, 236, 224, 0.8);
}
.cento-hero {
	display: flex;
	align-items: baseline;
	gap: 8px;
	margin-top: 6px;
}
.floating-quotes {
	margin: auto 0;
	display: flex;
	flex-direction: column;
	gap: clamp(18px, 3.4vh, 30px);
}
.float-quote {
	max-width: 88%;
	&.fq-0 { align-self: flex-start; text-align: left; }
	&.fq-1 { align-self: flex-end; text-align: right; opacity: 0.9; }
	&.fq-2 { align-self: flex-start; padding-left: 16px; text-align: left; opacity: 0.8; }
}
.fq-text {
	font-family: $serif;
	font-size: clamp(15px, 4.2vw, 18px);
	line-height: 1.65;
	color: #fff9ed;
	text-shadow: 0 4px 18px rgba(0, 0, 0, 0.65);
}
.fq-book {
	font-size: 12px;
	color: rgba(247, 210, 136, 0.82);
	margin-top: 4px;
}
.cento-foot {
	text-align: center;
	font-size: 12px;
	color: rgba(244, 236, 224, 0.62);
}

/* ==========================================================================
   8. 写作：暖灯书桌之上的手稿诗行（底部留白展现书桌与钢笔）
   ========================================================================== */
.stage-writing {
	justify-content: flex-start;
}
.manuscript-top {
	text-align: left;
	padding-top: clamp(14px, 3.5vh, 36px);
}
.ms-lead {
	font-size: 16px;
	color: rgba(244, 236, 224, 0.82);
}
.ms-giant {
	display: flex;
	align-items: baseline;
	gap: 8px;
	margin: 6px 0 14px;
}
.amber-num {
	font-family: $serif;
	font-size: clamp(50px, 14vw, 68px);
	font-weight: 700;
	line-height: 1;
	color: #f7cb75;
	text-shadow: 0 8px 32px rgba(232, 168, 73, 0.35);
}
.ms-meta {
	font-size: 15px;
	color: #f4ece0;
}
.ms-highlight {
	margin-top: 6px;
	font-size: 14px;
	color: #f7cb75;
}
.ms-notes {
	margin-top: clamp(18px, 3.5vh, 32px);
	font-size: 13px;
	line-height: 1.8;
	color: rgba(244, 236, 224, 0.82);
	.muted { color: rgba(244, 236, 224, 0.58); }
}

/* ==========================================================================
   9. 创作年历：无框 3×4 迷你月份点阵（参考 01:40，零滚动）
   ========================================================================== */
.stage-calendar {
	justify-content: space-between;
}
.cal-top {
	text-align: left;
}
.cal-headline {
	font-size: clamp(20px, 5.6vw, 25px);
	font-weight: 700;
	color: #fff8eb;
}
.cal-sub {
	font-size: 14px;
	color: rgba(244, 236, 224, 0.8);
	margin-top: 4px;
}
.cal-live {
	margin-top: 8px;
	font-size: 13px;
	color: #b5eb94;
}
.year-matrix {
	margin: auto 0;
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: clamp(10px, 2vh, 16px) 14px;
}
.mini-month {
	padding: 6px 4px;
	border: none;
	border-radius: 10px;
	background: transparent;
	text-align: left;
	cursor: pointer;
	transition: background 0.25s;
	&.selected { background: rgba(255, 255, 255, 0.1); }
	&.peak .mm-title { color: #f7cb75; }
}
.mm-title {
	display: block;
	font-family: $serif;
	font-size: 13px;
	font-weight: 700;
	color: rgba(244, 236, 224, 0.85);
	margin-bottom: 5px;
}
.mm-dots {
	display: grid;
	grid-template-columns: repeat(7, 1fr);
	gap: 3px;
}
.mm-dot {
	width: 100%;
	aspect-ratio: 1;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.16);
	&.lv1 { background: rgba(142, 201, 106, 0.48); }
	&.lv2 { background: rgba(142, 201, 106, 0.82); }
	&.lv3 { background: #e8b858; }
	&.lv4 { background: #fff0b8; box-shadow: 0 0 6px rgba(255, 232, 150, 0.85); }
}
.cal-foot {
	text-align: left;
	font-size: 13px;
	color: rgba(247, 210, 136, 0.9);
}

/* ==========================================================================
   10. 荣耀与勋章：3D 阶梯绶带 + 星群（参考 02:43）
   ========================================================================== */
.stage-honors {
	justify-content: space-around;
	text-align: left;
}
.honors-headline {
	font-family: $serif;
	font-size: clamp(26px, 7.4vw, 34px);
	color: #fff8eb;
}
.stairs-caption {
	font-size: 13px;
	color: rgba(244, 236, 224, 0.72);
	margin-bottom: 12px;
}
.ribbon-stairs {
	display: flex;
	flex-direction: column;
	gap: 12px;
}
.stair-bar {
	padding: 13px 18px;
	border-radius: 10px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	background: linear-gradient(95deg, rgba(242, 182, 88, 0.88) 0%, rgba(188, 108, 62, 0.78) 100%);
	box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
	transform: perspective(600px) rotateY(-6deg);
	&.st-1 {
		margin-left: 12px;
		background: linear-gradient(95deg, rgba(122, 186, 228, 0.85) 0%, rgba(86, 118, 198, 0.78) 100%);
	}
	&.st-2 {
		margin-left: 24px;
		background: linear-gradient(95deg, rgba(178, 142, 232, 0.85) 0%, rgba(118, 86, 186, 0.78) 100%);
	}
}
.stair-rank {
	font-size: 12px;
	font-weight: 700;
	color: rgba(255, 255, 255, 0.92);
	white-space: nowrap;
}
.stair-book {
	font-family: $serif;
	font-size: 16px;
	font-weight: 700;
	color: #ffffff;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.badge-cloud {
	display: flex;
	flex-wrap: wrap;
	gap: 12px 18px;
}
.star-node {
	font-size: 15px;
	color: #fff8eb;
	text-shadow: 0 2px 12px rgba(0, 0, 0, 0.5);
	i { font-style: normal; color: #f7cb75; margin-right: 4px; }
}

/* ==========================================================================
   11. 社区回声：错落交响排版（无网格框）
   ========================================================================== */
.stage-community {
	justify-content: space-between;
}
.comm-headline {
	text-align: left;
	font-family: $serif;
	font-size: clamp(24px, 7vw, 32px);
	color: #fff8eb;
}
.echo-stagger {
	margin: auto 0;
	display: flex;
	flex-direction: column;
	gap: clamp(14px, 2.8vh, 26px);
}
.echo-line {
	display: flex;
	align-items: baseline;
	gap: 10px;
	&.left { justify-content: flex-start; }
	&.right { justify-content: flex-end; }
}
.echo-num {
	font-family: $serif;
	font-size: clamp(38px, 11vw, 52px);
	font-weight: 700;
	line-height: 1;
	color: #fff8eb;
	&.warm { color: #f7cb75; }
}
.echo-txt {
	font-size: 15px;
	color: rgba(244, 236, 224, 0.82);
}
.comm-whisper {
	text-align: left;
	font-size: 13px;
	line-height: 1.75;
	color: rgba(244, 236, 224, 0.86);
	.muted { color: rgba(244, 236, 224, 0.58); margin-top: 4px; }
}

/* ==========================================================================
   12. 林间与红石：红石秘林之上（底部留白展示发光红石晶簇）
   ========================================================================== */
.stage-forest {
	justify-content: space-between;
	text-align: left;
}
.forest-upper {
	padding-top: clamp(16px, 4vh, 40px);
}
.forest-hero {
	display: flex;
	align-items: baseline;
	gap: 8px;
	margin: 8px 0 20px;
}
.emerald-num {
	font-family: $serif;
	font-size: clamp(50px, 14vw, 68px);
	font-weight: 700;
	line-height: 1;
	color: #b8f29c;
	text-shadow: 0 8px 30px rgba(126, 212, 137, 0.35);
}
.forest-streams {
	display: flex;
	flex-direction: column;
	gap: 10px;
	font-size: 15px;
	color: rgba(244, 236, 224, 0.9);
}
.ruby-line {
	color: #ff9c96;
	&.dim { color: rgba(255, 176, 170, 0.76); }
}
.forest-poem {
	font-size: 13px;
	color: rgba(244, 236, 224, 0.75);
	text-shadow: 0 2px 12px rgba(0, 0, 0, 0.8);
}

/* ==========================================================================
   13. 林间小秘密：反差萌聚光灯独白（参考 01:58）
   ========================================================================== */
.stage-secret {
	justify-content: space-between;
}
.secret-corner {
	text-align: left;
	font-size: 14px;
	letter-spacing: 2px;
	color: #b8f29c;
}
.secret-confession {
	margin: auto 0;
	text-align: center;
}
.sec-lead {
	font-size: 17px;
	color: #f4ece0;
}
.sec-hero {
	display: flex;
	align-items: baseline;
	justify-content: center;
	gap: 8px;
	margin: 10px 0 8px;
}
.sec-sub {
	font-size: 14px;
	color: rgba(244, 236, 224, 0.72);
}
.sec-friends {
	margin-top: clamp(24px, 4.5vh, 42px);
	display: flex;
	flex-direction: column;
	gap: 10px;
}
.friend-line {
	font-size: 15px;
	color: #fff8eb;
	&.muted { font-size: 14px; color: rgba(244, 236, 224, 0.74); }
}

/* ==========================================================================
   14. 年度最长情：破晓烟花高潮 + 3D 悬浮书（参考 02:34 - 02:38）
   ========================================================================== */
.stage-topbook {
	justify-content: space-between;
	align-items: center;
	text-align: center;
}
.topbook-head {
	padding-top: 8px;
}
.tb-intro {
	font-size: 14px;
	color: rgba(244, 236, 224, 0.78);
	letter-spacing: 1px;
}
.tb-title {
	font-family: $serif;
	font-size: clamp(24px, 6.8vw, 32px);
	color: #fff8eb;
	margin-top: 8px;
}
.tb-author {
	font-size: 13px;
	color: rgba(244, 236, 224, 0.68);
	margin-top: 4px;
}
.book-float-stage {
	position: relative;
	margin: auto 0;
	display: flex;
	align-items: center;
	justify-content: center;
}
.book-aura {
	position: absolute;
	width: 260px;
	height: 260px;
	border-radius: 50%;
	background: radial-gradient(circle, rgba(215, 166, 255, 0.34) 0%, rgba(232, 168, 73, 0.16) 50%, transparent 72%);
	filter: blur(12px);
}
.book-artifact {
	position: relative;
	border-radius: 4px 12px 12px 4px;
	box-shadow: -14px 24px 48px rgba(0, 0, 0, 0.62), 6px 2px 0 rgba(245, 238, 224, 0.22);
	transition: transform 0.25s ease-out;
	overflow: hidden;
	transform: perspective(900px) rotateX(-6deg) rotateY(-14deg) rotateZ(-3deg);
}
.book-crease {
	position: absolute;
	top: 0; bottom: 0; left: 0;
	width: 12px;
	z-index: 2;
	background: linear-gradient(90deg, rgba(0, 0, 0, 0.45), rgba(255, 255, 255, 0.18) 45%, transparent);
}
.book-img {
	display: block;
	width: clamp(132px, 37vw, 176px);
	height: clamp(180px, 50vw, 238px);
	object-fit: cover;
}
.book-fallback {
	display: flex;
	align-items: center;
	justify-content: center;
	background: linear-gradient(145deg, #392852, #1c142b);
	span { font-family: $serif; font-size: 54px; color: #f7cb75; }
}
.book-gloss {
	position: absolute;
	inset: 0;
	z-index: 3;
	background: linear-gradient(115deg, transparent 28%, rgba(255, 255, 255, 0.22) 48%, transparent 64%);
	transform: translateX(-130%);
}
.scene.is-active .book-gloss {
	animation: glossSweep 1.5s cubic-bezier(0.22, 1, 0.36, 1) 0.45s forwards;
}
@keyframes glossSweep { to { transform: translateX(140%); } }
.topbook-story {
	padding-bottom: 10px;
}
.tb-lead {
	font-size: 17px;
	font-weight: 600;
	color: #fff8eb;
}
.tb-foot {
	font-size: 14px;
	color: rgba(244, 236, 224, 0.75);
	margin-top: 6px;
}

/* ==========================================================================
   15. 总结终章：火漆落印 + 无框通透统计 + 海报按钮
   ========================================================================== */
.stage-summary {
	justify-content: space-between;
	align-items: center;
	text-align: center;
}
.finale-top {
	display: flex;
	flex-direction: column;
	align-items: center;
}
.wax-seal-wrap {
	position: relative;
	width: 74px;
	height: 74px;
	margin-bottom: 10px;
	display: flex;
	align-items: center;
	justify-content: center;
}
.seal-ripple {
	position: absolute;
	inset: 0;
	border-radius: 50%;
	border: 1.5px solid rgba(244, 210, 138, 0.7);
	opacity: 0;
}
.scene.is-active .seal-ripple {
	animation: rippleOut 1s cubic-bezier(0.16, 1, 0.3, 1) 0.28s forwards;
}
@keyframes rippleOut {
	0% { opacity: 0.85; transform: scale(0.85); }
	100% { opacity: 0; transform: scale(1.75); }
}
.wax-seal {
	position: relative;
	width: 100%;
	height: 100%;
	opacity: 0;
	svg { width: 100%; height: 100%; }
	span {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: $serif;
		font-size: 18px;
		font-weight: 700;
		color: #f7d288;
	}
}
.scene.is-active .wax-seal {
	animation: sealDrop 0.6s cubic-bezier(0.22, 1, 0.36, 1) 0.12s forwards;
}
@keyframes sealDrop {
	0% { opacity: 0; transform: scale(1.55) rotate(-12deg); }
	68% { opacity: 1; transform: scale(0.95) rotate(2deg); }
	100% { opacity: 1; transform: scale(1) rotate(0deg); }
}
.sum-who {
	font-size: 13px;
	color: rgba(244, 236, 224, 0.76);
	letter-spacing: 1px;
}
.sum-persona {
	font-family: $serif;
	font-size: clamp(32px, 9.2vw, 44px);
	color: #f7d288;
	letter-spacing: 3px;
	margin-top: 6px;
}
.sum-sub {
	font-size: 14px;
	color: rgba(244, 236, 224, 0.82);
	margin-top: 6px;
}
.open-stats-strip {
	width: 100%;
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: clamp(12px, 2.2vh, 20px) 8px;
	padding: clamp(12px, 2vh, 18px) 0;
	border-top: 1px solid rgba(255, 255, 255, 0.14);
	border-bottom: 1px solid rgba(255, 255, 255, 0.14);
}
.os-item {
	display: flex;
	flex-direction: column;
	gap: 3px;
	b { font-family: $serif; font-size: clamp(16px, 4.6vw, 20px); color: #fff8eb; font-variant-numeric: tabular-nums; }
	span { font-size: 11px; color: rgba(244, 236, 224, 0.66); }
}
.finale-actions {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
}
.poster-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 13px 34px;
	border-radius: 999px;
	border: none;
	font-size: 15px;
	font-weight: 700;
	letter-spacing: 1px;
	color: #1c1105;
	background: linear-gradient(125deg, #f7d282 0%, #e79d3d 60%, #d46e33 100%);
	box-shadow: 0 10px 28px rgba(212, 110, 51, 0.42);
	cursor: pointer;
	text-decoration: none;
	transition: transform 0.2s;
	&:active { transform: scale(0.95); }
	&:disabled { opacity: 0.65; cursor: wait; }
}
.replay-link {
	border: none;
	background: transparent;
	color: rgba(244, 236, 224, 0.78);
	font-size: 13px;
	padding: 4px 12px;
	cursor: pointer;
}
.colophon {
	font-size: 11px;
	color: rgba(244, 236, 224, 0.48);
}

/* 底部极简上滑提示（参考网易云底部小白箭头） */
.up-cue {
	position: absolute;
	bottom: calc(74px + var(--loghome-safe-bottom, 0px));
	left: 50%;
	transform: translateX(-50%);
	z-index: 10;
	pointer-events: none;
	animation: cueFloat 2s ease-in-out infinite;
	span {
		display: block;
		width: 10px;
		height: 10px;
		border-top: 2px solid rgba(255, 255, 255, 0.78);
		border-left: 2px solid rgba(255, 255, 255, 0.78);
		transform: rotate(45deg);
	}
	&.ink-dark span { border-color: rgba(70, 32, 12, 0.72); }
}
@keyframes cueFloat {
	0%, 100% { transform: translate(-50%, 3px); opacity: 0.45; }
	50% { transform: translate(-50%, -3px); opacity: 0.95; }
}

/* ==========================================================================
   零滚动四格海报弹窗
   ========================================================================== */
.share-overlay {
	position: fixed;
	inset: 0;
	z-index: 30;
	background: rgba(5, 9, 14, 0.9);
	backdrop-filter: blur(14px);
	-webkit-backdrop-filter: blur(14px);
	display: flex;
	align-items: center;
	justify-content: center;
	padding: calc(16px + var(--loghome-safe-top, 0px)) 16px calc(16px + var(--loghome-safe-bottom, 0px));
	box-sizing: border-box;
	overflow: hidden !important;
	animation: fadeIn 0.28s ease;
}
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
.share-dialog {
	width: 100%;
	max-width: 420px;
	height: 100%;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 12px;
	overflow: hidden !important;
}
.share-preview {
	max-height: 62vh;
	max-height: 62dvh;
	width: auto;
	max-width: 86vw;
	object-fit: contain;
	border-radius: 12px;
	box-shadow: 0 22px 64px rgba(0, 0, 0, 0.72);
}
.card-themes {
	display: flex;
	justify-content: center;
	gap: 8px;
}
.theme-chip {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 6px 13px;
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.07);
	border: 1px solid rgba(255, 255, 255, 0.16);
	color: #cbd5e0;
	font-size: 12px;
	cursor: pointer;
	&.active { color: #fff8eb; border-color: #f0b85a; background: rgba(232, 168, 73, 0.22); }
}
.theme-swatch {
	width: 11px;
	height: 11px;
	border-radius: 50%;
	border: 1px solid rgba(255, 255, 255, 0.5);
}
.share-btns {
	display: flex;
	gap: 12px;
}
.ghost-btn {
	padding: 11px 22px;
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.06);
	border: 1px solid rgba(255, 255, 255, 0.28);
	color: #f4ece0;
	font-size: 14px;
	cursor: pointer;
}
.share-tip {
	font-size: 11px;
	color: rgba(190, 202, 214, 0.7);
}

/* 非当前场景只保留静止画面，避免后台动画与翻页争抢主线程。 */
.scene:not(.is-active) .orb-circle,
.scene:not(.is-active) .iso-track,
.scene:not(.is-active) .cover-bubble {
	animation-play-state: paused;
}

/* 移动端优先保证手势与切场帧率，保留景深位移但去掉全屏模糊和混合。 */
@media (max-width: 600px), (pointer: coarse) {
	.camera-flare { display: none; }
	.scene {
		transform-style: flat;
		transition: opacity 0.68s cubic-bezier(0.16, 1, 0.3, 1), transform 0.76s cubic-bezier(0.16, 1, 0.3, 1);
	}
	.scene:not(.is-far) { will-change: transform, opacity; }
	.scene.is-active, .scene.is-ahead, .scene.is-behind { filter: none; }
	.scene-mid { transition: transform 0.72s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.64s ease; }
	.cine, .cine-left, .cine-right, .cine-zoom {
		filter: none !important;
		transition: opacity 0.56s ease, transform 0.64s cubic-bezier(0.16, 1, 0.3, 1);
	}
	.sound-btn, .user-chip {
		backdrop-filter: none;
		-webkit-backdrop-filter: none;
	}
}

/* 减少动态偏好降级 */
@media (prefers-reduced-motion: reduce) {
	.scene, .scene-mid, .cine, .cine-left, .cine-right, .cine-zoom {
		transition: none !important;
		filter: none !important;
	}
	.scene.is-active {
		.cine, .cine-left, .cine-right, .cine-zoom { opacity: 1; transform: none; }
		.scene-bg { animation: none !important; transform: scale(1.02); }
	}
	.camera-flare, .orb-circle, .iso-track, .cover-bubble, .book-gloss, .seal-ripple, .wax-seal, .up-cue, .sound-btn.playing .sound-bars i {
		animation: none !important;
	}
	.wax-seal { opacity: 1 !important; transform: none !important; }
}
</style>
