<template>
	<view class="content" v-dark>
		<div class="searchBar" :class="{ top: scrollTop <= 5 }" v-dark>
			<div class="search-input-wrapper clickable" @tap="navigateToSearch">
				<uni-icons type="search" size="18" color="#999"></uni-icons>
				<view class="search-input-placeholder">{{ $t('library.index.searchPlaceholder') }}</view>
			</div>
			<uni-icons type="chat" size="26" :color="$store.state.isDarkMode ? '#e5e5e5' : '#2d2d2d'"
				class="messageIcon clickable" @click="gotoMessage"></uni-icons>
		</div>
		<mescroll-body ref="mescrollRef" @init="mescrollInit" style="margin-top: calc(105rpx + var(--loghome-safe-top, 0px));" @down="downCallback"
			@up="upCallback" @scroll="onPageScroll" :fixed="false" :height="'100%'" :up="mescrollUpOption">
			<div class="appRecommendInfo clickable" @click="gotoUpdate" v-show="showAppRecommendInfo == 'android'">
				<div class="left">
					<view class="desc">
						{{ $t('library.index.recommendAppPrefix') }} <span style="color: rgb(234, 112, 52);">{{ $t('library.index.recommendAppBrand') }}</span>
					</view>
					<view class="desc">
						{{ $t('library.index.recommendExperiencePrefix') }}<span style="color: rgb(234, 112, 52);">{{ $t('library.index.recommendExperienceHighlight') }}</span>{{ $t('library.index.recommendExperienceSuffix') }} <uni-icons type="right" size="15"></uni-icons>
					</view>
				</div>
				<div class="right">
					<img :src="'./static/apprecommend/android.png'" alt="" />
				</div>
			</div>
			<view v-if="connectionStatus !== 'online'" class="library-offline" role="status">
				<text>{{ $t(connectionStatus === 'offline' ? 'offline.status' : 'offline.unreachable') }}</text>
			</view>
			<HorizontalTags v-if="connectionStatus === 'online'" ref="HorizontalTagsRef"></HorizontalTags>
			<bookshelfHorizontal ref="bookshelfHorizontalRef"></bookshelfHorizontal>
			<template v-for="item in collections">
			<home-rank-board v-if="item.collection_title === '最近更新'" :key="item.collection_id" ref="homeRankBoardRef" v-show="keyword.length == 0" />
			<banner v-else-if="item.collection_title === 'banner'" :key="item.collection_id" page="library" v-show="keyword.length == 0" />
			<div v-else-if="item.novels.length" class="card" :key="item.collection_id" v-show="keyword.length == 0" v-dark
				:class="{ 'is-refreshing': denseCardRefreshAnimating }">
				<div class="head clickable" @click="gotoCollections(item.collection_title)">
					<div class="title">
						<p>
							<template v-if="(item.collection_title || '').startsWith('原木力')"><LogPowerWordmark />{{ item.collection_title.slice(3) }}</template><template v-else>{{ item.collection_title }}</template>
						</p>
						<div class="lightLine" v-dark></div>
						<log-image :src="item.icon" alt="" class="icon" v-show="item.icon != ''" />
					</div>
					<div class="more">
						<uni-icons type="right" size="20"
							:color="$store.state.isDarkMode ? '#b8b8b8' : 'rgb(142,130,109)'"></uni-icons>
					</div>
				</div>

				<div class="novels-slide" v-if="item.collection_type == 'slide'" style="min-height: 200rpx;">
					<transition-group name="fade" class="transition" type="in-out">
						<bookInCase v-for="novel in item['novels']" :bookName="novel.name" :picUrl="novel.picUrl"
							:haycraft="isHayCraftWork(novel) && !isHayCraftSpecialCollection(item)"
							:certShell="specialCertShell(item, novel)"
							:manga="novel.novel_type === 'manga'"
							:world="novel.novel_type === 'world'"
							:key="novel.novel_id" @click.native="readBook(novel, novel.novel_id, $event)"
							:id="'book-cover-' + novel.novel_id"></bookInCase>
					</transition-group>
				</div>
				<div class="novel-lists" v-else-if="item.collection_type == 'cards'" style="min-height: 200rpx;">
					<transition-group name="fade" class="transition" type="in-out">
						<div v-for="novel in item['novels'].slice(0, 4)" :key="novel.novel_id">
							<div @click="readBook(novel, novel.novel_id, $event)"
								class="books clickable" v-dark :id="'book-cover-' + novel.novel_id">
								<log-image :src="novel.picUrl + '?thumbnail=1'" alt=""
									:onerror="`onerror=null;src='` + $backupResources.bookCover + `'`"
									style="border-radius: 10rpx; transform:scale(.90)" />
								<text v-if="novel.novel_type === 'manga'" class="manga-cover-badge">{{ $t('library.index.badgeManga') }}</text>
								<text v-if="novel.novel_type === 'world'" class="world-cover-badge">{{ $t('library.index.badgeWorld') }}</text>
								<div class="bookInfo" style="margin-left:10rpx;">
									<div class="title title-with-haycraft">
										<text class="book-title-text">{{ novel.name }}</text>
										<haycraft-mark v-if="isHayCraftWork(novel)" />
									</div>
									<view class="author">
										<log-image :src="novel.avatar_url" alt="" class="auther_avatar"
											onerror="onerror=null;src='../static/user/defaultAvatar.jpg'" />
										<div class="auther_name">{{ novel.user_name }}</div>
									</view>
									<div class="description">{{ novel.content }}</div>
								</div>
							</div>
						</div>
					</transition-group>
				</div>

				<div class="dense-card-outer-container" v-else-if="item.collection_type == 'dense_card'"
					style="min-height: 200rpx;">
					<view class="dense-card-skeleton" v-if="denseCardLoading">
						<swiper-item class="dense-card-swiper-item">
							<view class="dense-card-page">
								<view class="dense-card-column">
									<view class="dense-card-item">
										<view class="skeleton-rank"></view>
										<view class="skeleton-cover"></view>
										<view class="skeleton-info">
											<view class="skeleton-title"></view>
											<view class="skeleton-author"></view>
										</view>
									</view>
									<view class="dense-card-item">
										<view class="skeleton-rank"></view>
										<view class="skeleton-cover"></view>
										<view class="skeleton-info">
											<view class="skeleton-title"></view>
											<view class="skeleton-author"></view>
										</view>
									</view>
									<view class="dense-card-item">
										<view class="skeleton-rank"></view>
										<view class="skeleton-cover"></view>
										<view class="skeleton-info">
											<view class="skeleton-title"></view>
											<view class="skeleton-author"></view>
										</view>
									</view>
								</view>
								<view class="dense-card-column">
									<view class="dense-card-item">
										<view class="skeleton-rank"></view>
										<view class="skeleton-cover"></view>
										<view class="skeleton-info">
											<view class="skeleton-title"></view>
											<view class="skeleton-author"></view>
										</view>
									</view>
									<view class="dense-card-item">
										<view class="skeleton-rank"></view>
										<view class="skeleton-cover"></view>
										<view class="skeleton-info">
											<view class="skeleton-title"></view>
											<view class="skeleton-author"></view>
										</view>
									</view>
									<view class="dense-card-item">
										<view class="skeleton-rank"></view>
										<view class="skeleton-cover"></view>
										<view class="skeleton-info">
											<view class="skeleton-title"></view>
											<view class="skeleton-author"></view>
										</view>
									</view>
								</view>
							</view>
						</swiper-item>
					</view>
					<swiper class="dense-card-swiper" :style="{ height: (Math.min(3, item.novels.length) * 170 + 10) + 'rpx' }" v-show="!denseCardLoading" :indicator-dots="false" :autoplay="false" :interval="3000"
						:duration="500" :circular="item.novels.length > 6" indicator-active-color="#FFD700"
						indicator-color="rgba(255, 255, 255, 0.4)">
						<swiper-item v-for="page in Math.ceil(item.novels.length / 6)" :key="'page-' + page" class="dense-card-swiper-item">
							<div class="dense-card-page">
								<div class="dense-card-column">
									<div class="dense-card-item clickable"
										v-for="(novel, index) in item['novels'].slice((page - 1) * 6, (page - 1) * 6 + 3)"
										:key="novel.novel_id" @click="readBook(novel, novel.novel_id, $event)"
										:id="'book-cover-' + novel.novel_id">
										<div class="dense-card-rank" :class="{ 'rank-top': (page - 1) * 6 + index < 3 }">
											{{ (page - 1) * 6 + index + 1 }}</div>
										<log-image :src="novel.picUrl + '?thumbnail=1'" alt="" class="dense-card-cover"
											:onerror="`onerror=null;src='` + $backupResources.bookCover + `'`" />
										<text v-if="novel.novel_type === 'manga'" class="manga-cover-badge">{{ $t('library.index.badgeManga') }}</text>
										<text v-else-if="novel.novel_type === 'world'" class="world-cover-badge">{{ $t('library.index.badgeWorld') }}</text>
										<div class="dense-card-info">
											<div class="dense-card-title title-with-haycraft">
												<text class="dense-title-text">{{ novel.name }}</text>
												<haycraft-mark v-if="isHayCraftWork(novel)" class="dense-haycraft-mark" size="small" />
											</div>
											<div class="dense-card-author">{{ novel.user_name }}</div>
										</div>
									</div>
								</div>
								<div class="dense-card-column">
									<div class="dense-card-item clickable"
										v-for="(novel, index) in item['novels'].slice((page - 1) * 6 + 3, page * 6)"
										:key="novel.novel_id" @click="readBook(novel, novel.novel_id, $event)"
										:id="'book-cover-' + novel.novel_id">
										<div class="dense-card-rank" :class="{ 'rank-top': (page - 1) * 6 + 3 + index < 3 }">
											{{ (page - 1) * 6 + 3 + index + 1 }}</div>
										<log-image :src="novel.picUrl + '?thumbnail=1'" alt="" class="dense-card-cover"
											:onerror="`onerror=null;src='` + $backupResources.bookCover + `'`" />
										<text v-if="novel.novel_type === 'manga'" class="manga-cover-badge">{{ $t('library.index.badgeManga') }}</text>
										<text v-else-if="novel.novel_type === 'world'" class="world-cover-badge">{{ $t('library.index.badgeWorld') }}</text>
										<div class="dense-card-info">
											<div class="dense-card-title title-with-haycraft">
												<text class="dense-title-text">{{ novel.name }}</text>
												<haycraft-mark v-if="isHayCraftWork(novel)" class="dense-haycraft-mark" size="small" />
											</div>
											<div class="dense-card-author">{{ novel.user_name }}</div>
										</div>
									</div>
								</div>
							</div>
						</swiper-item>
					</swiper>
				</div>

			</div>
			</template>

			<div v-for="item in [...searchBooks, ...books]" :key="item.novel_id">
				<div @click="readBook(item, item.novel_id, $event)" class="books clickable" v-dark :id="'book-cover-' + item.novel_id">
					<log-image :src="item.picUrl + '?thumbnail=1'" alt=""
						:onerror="`onerror=null;src='` + $backupResources.bookCover + `'`" />
					<text v-if="item.novel_type === 'manga'" class="manga-cover-badge">{{ $t('library.index.badgeManga') }}</text>
					<text v-else-if="item.novel_type === 'world'" class="world-cover-badge">{{ $t('library.index.badgeWorld') }}</text>
					<div class="bookInfo">
					<div class="title title-with-haycraft">
						<text class="book-title-text">{{ item.name }}</text>
						<haycraft-mark v-if="isHayCraftWork(item)" />
						</div>
						<view class="author">
							<log-image :src="item.auther_avatar" alt="" class="auther_avatar"
								onerror="onerror=null;src='../static/user/defaultAvatar.jpg'" />
							<div class="auther_name">{{ item.author_name }}</div>
						</view>
						<div class="description">{{ item.content }}</div>
					</div>
				</div>
			</div>

			<div class="underBar"></div>
		</mescroll-body>
	</view>
</template>

<script>
import LogPowerWordmark from '@/components/LogPowerWordmark.vue'
import axios from 'axios'
import { connection, isOffline } from '../lib/connectivity.js'
import { getOfflineReaderUrl } from '../lib/offlineReader.js'
import bookInCase from '../components/book_in_case.vue'
import popup from "@/components/ge-popup.vue"
import bookshelfHorizontal from "@/components/bookshelf-horizontal.vue"
import MescrollMixin from "@/uni_modules/mescroll-uni/components/mescroll-uni/mescroll-mixins.js";
import darkModeMixin from '@/mixins/dark-mode.js'
import banner from '@/components/banner.vue'
import HorizontalTags from '../components/horizontal-tags.vue';
import HaycraftMark from '@/components/haycraft-mark.vue'
import HomeRankBoard from '@/components/home-rank-board.vue'

const LIBRARY_FIRST_SCREEN_CACHE_KEY = 'loghome_library_first_screen_cache';
const LIBRARY_FIRST_SCREEN_CACHE_VERSION = 4;

export default {
	components: {
    LogPowerWordmark,
		bookInCase, popup, banner, bookshelfHorizontal, HorizontalTags, HaycraftMark, HomeRankBoard
	},
	mixins: [MescrollMixin, darkModeMixin], // 使用mixin
	data() {
		return {
			scrollTop: 0,
			books: [],
			collections: [],
			certMap: null,
			timer: undefined,
			searchBooks: [],
			keyword: "",
			appUpdate: {
				hasUpdate: false,
				version: '1.0',
				desc: '1.更新内容更新内容 <br/> 2.更新内容更新内容 <br/>2.更新内容更新内容',
				update_url: ""
			},
			showAppRecommendInfo: "none",
			hasLibraryCache: false,
			denseCardRefreshAnimating: false,
			denseCardRefreshTimer: null,
			denseCardLoading: true,
			mescrollUpOption: {
				toTop: {
					theme: 'minecraft',
					width: 88,
					right: 24,
					bottom: 120,
					radius: 0
				},
				page: {
					size: 6
				}
			}
		}
	},
	computed: {
		connectionStatus() { return connection.status; }
	},
	onLoad() {
		this.restoreFirstScreenCache();
	},
	onShow() {
		this.reloadComponents();
		if (connection.status !== 'offline') {
			this.refreshFirstScreenRecommends({ silent: true });
			this.checkSystem();
		}
		this.syncLibraryScrollAfterShow();
	},
	watch: {
		connectionStatus(status, previous) {
			if (status === 'online' && previous !== 'online') {
				this.reloadComponents();
				this.refreshFirstScreenRecommends({ silent: true });
			}
		}
	},
	onHide() {
		this.teardownLibraryScrollTracking();
	},
	beforeUnmount() {
		this.clearDenseCardAnimation();
		this.teardownLibraryScrollTracking();
	},
	beforeDestroy() {
		this.clearDenseCardAnimation();
		this.teardownLibraryScrollTracking();
	},
	onUnload() {
		this.teardownLibraryScrollTracking();
	},
	methods: {
		isHayCraftWork(novel) {
			if (!novel || typeof novel !== 'object') return false;
			if (novel.is_haycraft === true || Number(novel.is_haycraft) === 1) return true;

			// 兼容带完整标签数据的缓存或其他接口响应。
			const rawTags = novel.tags || novel.tag_names || novel.tagNames || novel.tag_name || [];
			const tags = Array.isArray(rawTags) ? rawTags : [rawTags];
			return tags.some((tag) => {
				const name = tag && typeof tag === 'object' ? tag.tag_name || tag.name : tag;
				return String(name || '').toLowerCase().includes('haycraft');
			});
		},
		isHayCraftSpecialCollection(item) {
			const title = (item && item.collection_title) || '';
			return title.includes('干草块文会') && title.includes('特辑');
		},
		specialCertShell(item, novel) {
			if (!this.certMap || !this.isHayCraftSpecialCollection(item)) return '';
			return this.certMap[String(novel.author_id)] || '';
		},
		ensureCertMap(collections) {
			if (this.certMap !== null) return;
			if (!(collections || []).some(this.isHayCraftSpecialCollection)) return;
			axios.get(this.$baseUrl + '/users/certifications_map', {}).then((res) => {
				this.certMap = res.data && typeof res.data === 'object' ? res.data : {};
			}).catch(() => {
				this.certMap = {};
			});
		},
		getLibraryDocumentScrollTop() {
			if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
			const roots = [
				window,
				document.scrollingElement,
				document.documentElement,
				document.body,
				document.querySelector('uni-app')
			];
			return roots.reduce((max, root) => Math.max(max, this.getLibraryScrollTop(root)), 0);
		},
		getLibraryScrollTop(container) {
			if (!container || typeof window === 'undefined' || typeof document === 'undefined') {
				return 0;
			}
			if (container === window) {
				return Math.max(
					0,
					Number(window.pageYOffset || 0),
					Number(document.documentElement.scrollTop || 0),
					Number(document.body.scrollTop || 0)
				);
			}
			return Math.max(0, Number(container.scrollTop || 0));
		},
		syncLibraryScrollPosition(scrollTop) {
			const normalizedTop = Math.max(0, Number(scrollTop || 0));
			this.scrollTop = normalizedTop;
			if (this.mescroll && typeof this.mescroll.onPageScroll === 'function') {
				this.mescroll.onPageScroll({ scrollTop: normalizedTop });
			}
		},
		setupLibraryScrollTracking() {
			if (typeof window === 'undefined' || typeof document === 'undefined') {
				return;
			}
			const containers = [window, document.scrollingElement, document.documentElement, document.body, document.querySelector('uni-app')]
				.filter((container, index, list) => container && list.indexOf(container) === index);
			const trackedContainers = this._libraryScrollContainers || [];
			const sameContainers = trackedContainers.length === containers.length &&
				trackedContainers.every((container) => containers.indexOf(container) >= 0);
			if (!sameContainers) {
				this.teardownLibraryScrollTracking();
				this._libraryScrollContainers = containers;
				this._libraryScrollHandler = (event) => {
					this.syncLibraryScrollPosition(this.getLibraryDocumentScrollTop());
					// Android WebView may scroll uni-app instead of emitting the page bottom hook.
					const target = event.target === document || event.target === window
						? document.scrollingElement || document.documentElement : event.target;
					if (target && target.clientHeight > 0 && target.scrollHeight > target.clientHeight &&
						target.scrollHeight - target.clientHeight - target.scrollTop <= 150 && this.mescroll) {
						this.mescroll.onReachBottom();
					}
				};
				containers.forEach((container) => container.addEventListener('scroll', this._libraryScrollHandler, { passive: true }));
			}

			this.syncLibraryScrollPosition(this.getLibraryDocumentScrollTop());
		},
		syncLibraryScrollAfterShow() {
			this.clearLibraryScrollSyncTimers();
			const sync = () => {
				this.setupLibraryScrollTracking();
				const currentTop = this.getLibraryDocumentScrollTop();
				this.syncLibraryScrollPosition(currentTop);
			};
			this.$nextTick(sync);
			this._libraryScrollSyncTimers = [80, 260].map((delay) => setTimeout(sync, delay));
		},
		clearLibraryScrollSyncTimers() {
			(this._libraryScrollSyncTimers || []).forEach((timer) => clearTimeout(timer));
			this._libraryScrollSyncTimers = [];
		},
		teardownLibraryScrollTracking() {
			this.clearLibraryScrollSyncTimers();
			(this._libraryScrollContainers || []).forEach((container) => {
				if (this._libraryScrollHandler && typeof container.removeEventListener === 'function') {
					container.removeEventListener('scroll', this._libraryScrollHandler);
				}
			});
			this._libraryScrollContainers = [];
			this._libraryScrollHandler = null;
		},
		restoreFirstScreenCache() {
			try {
				const cache = uni.getStorageSync(LIBRARY_FIRST_SCREEN_CACHE_KEY);
				if (!cache || cache.version !== LIBRARY_FIRST_SCREEN_CACHE_VERSION) {
					return;
				}
				const cachedCollections = (Array.isArray(cache.collections) ? cache.collections : [])
					.filter((item) => Number(item.isValid) === 1)
					.sort((a, b) => Number(a.collection_id) - Number(b.collection_id));
				const cachedBooks = Array.isArray(cache.books) ? cache.books : [];
				if (!cachedCollections.length && !cachedBooks.length) {
					return;
				}
				this.collections = cachedCollections;
				this.books = cachedBooks;
				this.hasLibraryCache = true;
				this.ensureCertMap(cachedCollections);
			} catch (error) {
				console.error('restoreFirstScreenCache failed:', error);
			}
		},
		persistFirstScreenCache() {
			try {
				uni.setStorageSync(LIBRARY_FIRST_SCREEN_CACHE_KEY, {
					version: LIBRARY_FIRST_SCREEN_CACHE_VERSION,
					updatedAt: Date.now(),
					collections: this.collections,
					books: this.books
				});
				this.hasLibraryCache = this.collections.length > 0 || this.books.length > 0;
			} catch (error) {
				console.error('persistFirstScreenCache failed:', error);
			}
		},
		clearDenseCardAnimation() {
			if (this.denseCardRefreshTimer) {
				clearTimeout(this.denseCardRefreshTimer);
				this.denseCardRefreshTimer = null;
			}
			this.denseCardRefreshAnimating = false;
		},
		triggerDenseCardAnimation() {
			this.clearDenseCardAnimation();
			this.$nextTick(() => {
				this.denseCardRefreshAnimating = true;
				this.denseCardRefreshTimer = setTimeout(() => {
					this.denseCardRefreshAnimating = false;
					this.denseCardRefreshTimer = null;
				}, 650);
			});
		},
		async refreshFirstScreenRecommends(options = {}) {
			const { silent = false } = options;
			const requestId = (this._recommendRequestId || 0) + 1;
			this._recommendRequestId = requestId;
			this.denseCardLoading = true;
			try {
				const res = await axios.get(this.$baseUrl + '/library/recommand/get_library_collections', { timeout: 6500 });
				// All blocks, including Banner and the rank board, follow the enabled collection order.
				const collections = (Array.isArray(res.data) ? res.data : [])
					.filter((item) => Number(item.isValid) === 1)
					.sort((a, b) => Number(a.collection_id) - Number(b.collection_id));
				const collectionWithNovels = await Promise.all(collections.map(async (item) => {
					if (item.collection_title === 'banner' || item.collection_title === '最近更新') return { ...item, novels: [] };
					try {
						const novelsRes = await axios.get(this.$baseUrl + '/library/recommand/get_library_recommend_titles', {
							params: { title: item.collection_title, page: 1, amount: 12 }
						});
						return {
							...item,
							novels: Array.isArray(novelsRes.data) ? novelsRes.data : []
						};
					} catch (error) {
						console.error('refreshFirstScreenRecommends title failed:', item.collection_title, error);
						return {
							...item,
							novels: []
						};
					}
				}));
				if (requestId !== this._recommendRequestId) return;
				this.collections = collectionWithNovels;
				this.persistFirstScreenCache();
				this.ensureCertMap(collectionWithNovels);
				this.denseCardLoading = false;
				this.$nextTick(() => {
					this.triggerDenseCardAnimation();
				});
			} catch (error) {
				if (requestId !== this._recommendRequestId) return;
				if (!silent && !this.hasLibraryCache) {
					uni.showToast({
						title: this.$t('library.index.offlineMode'),
						icon: 'none',
						duration: 2000
					});
				} else {
					console.error('refreshFirstScreenRecommends failed:', error);
				}
				this.denseCardLoading = false;
			}
		},
		reloadComponents() {
			if (this.$refs.bookshelfHorizontalRef) this.$refs.bookshelfHorizontalRef.loadBooks();
			if (isOffline()) return;
			if (this.$refs.HorizontalTagsRef) this.$refs.HorizontalTagsRef.loadTags();
			const rankBoards = this.$refs.homeRankBoardRef;
			(Array.isArray(rankBoards) ? rankBoards : rankBoards ? [rankBoards] : []).forEach(board => board.reload());
		},
		onPageScroll(ev) {
			const scrollTop = ev && ev.scrollTop != null
				? ev.scrollTop
				: ev && ev.detail && ev.detail.scrollTop != null
					? ev.detail.scrollTop
					: this.getLibraryScrollTop();
			this.syncLibraryScrollPosition(scrollTop);
		},
		mescrollInit(mescroll) {
			this.mescroll = mescroll;
			this.$nextTick(() => {
				this.setupLibraryScrollTracking();
			});
		},
		downCallback() {
			this.refreshPage();
			this.checkUpdate();
			this.checkAncientVersion();
			this.reloadComponents();
			this.mescroll.resetUpScroll();
			// if(window.jsBridge.inApp){
			// 	window.jsBridge.vibrate();
			// }
		},
		upCallback(page) {
			this.getMoreNovels(page);
		},
		//刷新页面
		async refreshPage() {
			// 刷新推荐内容
			await this.refreshFirstScreenRecommends({ silent: this.hasLibraryCache });
		},
		async getMoreNovels(page = { num: 1 }) {
			//获取更多小说
			const isFirstPage = !page || page.num === 1;
			try {
				const res = await axios.get(this.$baseUrl + '/library/get_novels_all', {
					params: { page: page.num || 1, amount: page.size || this.mescrollUpOption.page.size }
				});
				const novels = Array.isArray(res.data) ? res.data : [];
				const combined = isFirstPage ? novels : [...this.books, ...novels];
				const seen = new Set();
				this.books = combined.filter(novel => {
					if (seen.has(novel.novel_id)) return false;
					seen.add(novel.novel_id);
					return true;
				});
				this.persistFirstScreenCache();
				const pageSize = page.size || this.mescrollUpOption.page.size;
				const hasNext = novels.length >= pageSize;
				this.mescroll.endSuccess(novels.length, hasNext);
			} catch (error) {
				if (!this.hasLibraryCache) {
					uni.showToast({
						title: error.toString(),
						icon: 'none',
						duration: 2000
					});
				} else {
					console.error('getMoreNovels failed:', error);
				}
				this.mescroll.endErr();
			} finally {
				uni.hideLoading();
			}
		},

		//响应进入书籍详情页面事件
		async readBook(novel,novel_id, event) {
			if (novel_id > 0) {
				if (isOffline()) {
					const url = await getOfflineReaderUrl(novel_id).catch(() => '');
					uni.navigateTo({ url: url || '/pages/readers/allArticles?id=' + Number(novel_id) });
					return;
				}
				// 漫画直接进漫画详情，避免先经小说详情页再重定向
				const url = novel && novel.novel_type === 'manga'
					? '/pages/readers/mangaInfo?id=' + novel_id
					: './readers/bookInfo?id=' + novel_id + '&from=library';
				uni.navigateTo({
					url
				})
			}
		},
		//刷新推荐
		async refreshRecommends(options = {}) {
			return this.refreshFirstScreenRecommends(options);
		},
		// 跳转到搜索页面
		navigateToSearch() {
			uni.navigateTo({
				url: '/pages/community/search?origin=library'
			});
		},

		// 搜索图书馆 - 保留此函数以防其他地方调用
		searchLibrary(e) {
			clearTimeout(this.timer);
			let _this = this;
			this.keyword = e;
			// 这里使用延时节流
			this.timer = setTimeout(() => {
				axios.get(_this.$baseUrl + '/library/get_novels_search?keyword=' + e, {}).then((res) => {
					_this.searchBooks = res.data;
					if (!isNaN(parseInt(_this.keyword)) && res.data.length != 0) {
						_this.books = [];
					}
				}).catch(function (error) {
					uni.showToast({
						title: error.toString(),
						icon: 'none',
						duration: 2000
					});
				}).then(function () {
					uni.hideLoading();
				})
			}, 500)
		},
		//前往推荐集合的详情界面
		gotoCollections(title) {
			uni.navigateTo({
				url: './readers/collections?title=' + encodeURIComponent(title)
			})
		},
		//检查更新
		checkUpdate() {
			let isApp = window.jsBridge && window.jsBridge.inApp;
			if (!isApp) {
				console.log("not in app")
				return;
			}
			let appVersion = this.$store.state.appVersion;
			axios.get(this.$baseUrl + '/app/get_app_update', {}).then((res) => {
				const update = res.data[0];
				// console.error(update.version_number, String(appVersion))
				if (update.version_number > appVersion) {
					// 直接跳转到update页面，由update页面自己获取数据
					uni.navigateTo({
						url: '/pages/update'
					});
				}
			}).catch(function (error) {
				uni.showToast({
					title: error.toString(),
					icon: 'none',
					duration: 2000
				});
			}).then(function () {
				uni.hideLoading();
			})
		},
		gotoMessage() {
			uni.navigateTo({
				url: "./community/message"
			})
		},
		//通过某些技术手段（如版本特性）检查是否是超远古版本
		checkAncientVersion() {
			//检查是否内测期间的超远古热更新版本
			if (sessionStorage.getItem("appVersion") != undefined) {
				uni.navigateTo({
					url: "./apps/badVersion"
				})
			}
		},
		checkSystem() {
			let isApp = window.jsBridge && window.jsBridge.inApp;
			if (!isApp) {
				// 检测是安卓系统还是iOS系统
				let userAgent = navigator.userAgent || navigator.vendor || window.opera;
				if (/android/i.test(userAgent)) {
					this.showAppRecommendInfo = "android"
				} else if (/iPad|iPhone|iPod/.test(userAgent) && !window.MSStream) {
					// iOS系统
					this.showAppRecommendInfo = "ios"
				} else {
					// 其他系统
					this.showAppRecommendInfo = "none"
				}
			}
			return 'app';
		},
		gotoUpdate() {
			uni.navigateTo({
				url: "/pages/update"
			})
		}
	}
}
</script>

<style scoped lang="scss">
.library-offline {
	margin: 18rpx 28rpx;
	padding: 26rpx;
	border-radius: 16rpx;
	background: rgba(97, 163, 114, .14);
}


.content {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	flex-flow: wrap;
	background-color: #fefefe;
	width: 100vw;

	&.dark-mode {
		background-color: var(--background-color-secondary);
	}

	div.searchBar {
		position: fixed;
		width: calc(100vw - 10rpx);
		z-index: 10;
		top: 0;
		left: 0;
		margin: 0 0rpx;
		padding-right: 10rpx;
		padding-top: calc(5rpx + var(--loghome-safe-top, 0px));
		padding-bottom: 5rpx;
		background-color: rgb(255, 255, 255);
		display: flex;
		align-items: center;
		height: 110rpx;
		box-shadow:
			0px 0px 2.2px rgba(0, 0, 0, 0.02),
			0px 0px 5.3px rgba(0, 0, 0, 0.028),
			0px 0px 10px rgba(0, 0, 0, 0.035),
			0px 0px 17.9px rgba(0, 0, 0, 0.042),
			0px 0px 33.4px rgba(0, 0, 0, 0.05),
			0px 0px 80px rgba(0, 0, 0, 0.07);

		&.top {
			background-color: #FEFEFE;
			box-shadow: none;
		}

		&.dark-mode {
			background-color: var(--card-background);
		}

		.messageIcon {
			margin: 24rpx 5rpx 20rpx 5rpx;
		}

		.search-input-wrapper {
			flex: 1;
			display: flex;
			align-items: center;
			background-color: #f5f5f5;
			border-radius: 36rpx;
			padding: 0 20rpx;
			height: 72rpx;
			margin-right: 25rpx;
			margin-left: 25rpx;

			.dark-mode & {
				background-color: #333;
			}
		}

		.search-input-placeholder {
			flex: 1;
			height: 72rpx;
			line-height: 72rpx;
			padding: 0 20rpx;
			font-size: 28rpx;
			color: #999;
		}
	}



	div.card {
		margin: 20rpx 0rpx;
		padding: 0 0 0rpx 0;
		box-sizing: border-box;
		// background-color:rgb(255,255,255);

		&.dark-mode {
			background-color: var(--card-background);
		}

		&.is-refreshing {
			.dense-card-item {
				will-change: transform, opacity;
				animation: card-refresh 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
			}

			.dense-card-item:nth-child(1) { animation-delay: 0s; }
			.dense-card-item:nth-child(2) { animation-delay: 0.06s; }
			.dense-card-item:nth-child(3) { animation-delay: 0.12s; }
			.dense-card-item:nth-child(4) { animation-delay: 0.18s; }
			.dense-card-item:nth-child(5) { animation-delay: 0.24s; }
			.dense-card-item:nth-child(6) { animation-delay: 0.30s; }
		}

		.head {
			margin: 0rpx 25rpx;
			padding: 10rpx 0 10rpx 0;
			min-height: 45rpx;
			display: flex;
			align-items: center;
			gap: 16rpx;

			div.title {
				display: flex;
				align-items: center;
				gap: 12rpx;
				min-width: 0;
				font-size: 35rpx;
				font-weight: bold;
				color: rgb(45, 45, 45);
				margin: 0;
				line-height: 45rpx;
				position: relative;

				.dark-mode & {
					color: var(--text-color-primary);
				}

				p {
					position: relative;
					z-index: 1;
					margin: 0;
					overflow-wrap: anywhere;
				}

				.lightLine {
					width: 100%;
					height: 30rpx;
					background-color: rgb(161, 255, 127);
					border-radius: 20rpx;
					position: absolute;
					bottom: 0;
					z-index: 0;

					&.dark-mode {
						background-color: rgb(57, 88, 46);
					}
				}

				.icon {
					width: 55rpx;
					height: 55rpx;
					flex-shrink: 0;
					border-radius: 20rpx;
					z-index: 0;
					filter: drop-shadow(0px 2px 10rpx #17181944);
				}
			}

			div.more {
				display: flex;
				margin-left: auto;
				flex-shrink: 0;

				p {
					color: rgb(142, 130, 109);
					font-size: 30rpx;
					line-height: 44rpx;
					height: 44rpx;

					.dark-mode & {
						color: var(--text-color-regular);
					}
				}

				.moreImg {
					height: 30rpx;
					width: 30rpx;
					margin-right: 8rpx;
				}
			}
		}

		div.novels-slide {
			.transition {
				width: 100vw;
				display: flex;
				flex-direction: row;
				overflow: auto;
				font-size: 30rpx;
				align-items: flex-start;
				overflow-y: hidden;
			}
		}

		div.novels-slide::-webkit-scrollbar {
			display: none;
		}

		div.novel-cards {
			.transition {
				width: 100vw;
				display: flex;
				flex-direction: row;
				justify-content: center;
				flex-flow: wrap;
				overflow: auto;
				font-size: 30rpx;
			}
		}
	}

	.books {
		position: relative;
		height: 260rpx;
		width: calc(100vw - 40rpx);
		margin: 20rpx;
		display: flex;
		background-color: rgb(255, 255, 255);
		border-radius: 10rpx;

		&.dark-mode {
			background-color: #252525 !important;
		}

		img {
			height: 260rpx;
			width: 200rpx;
			border-radius: 10rpx 0 0 10rpx;
			margin: 0rpx;
			flex-shrink: 0;
		}

		.bookInfo {
			margin-left: 30rpx;
			margin-top: 22rpx;

			.title {
				font-size: 34rpx;
				height: 42rpx;
				margin-bottom: 10rpx;
				overflow: hidden;
				display: -webkit-box;
				font-weight: bold;
				-webkit-box-orient: vertical;
				-webkit-line-clamp: 1;
				color: rgb(45, 45, 45);
				margin: 5rpx;

				.dark-mode & {
					color: var(--text-color-primary);
				}
			}

			.author {
				position: relative;
				margin-top: 15rpx;
				margin-bottom: 10rpx;
				width: 40vw;

				.auther_avatar {
					position: absolute;
					top: 0rpx;
					left: 5rpx;
					height: 35rpx;
					width: 35rpx;
					border-radius: 5rpx;
				}

				.auther_name {
					font-size: 25rpx;
					// font-weight: bold;
					color: rgb(45, 45, 45);
					overflow: hidden;
					margin-left: 45rpx;
					display: -webkit-box;
					-webkit-box-orient: vertical;
					-webkit-line-clamp: 1;

					.dark-mode & {
						color: var(--text-color-primary);
					}
				}
			}

			.description {
				font-size: 25rpx;
				color: rgb(142, 130, 109);
				margin: 5rpx;
				margin-right: 10rpx;
				overflow: hidden;
				display: -webkit-box;
				-webkit-box-orient: vertical;
				-webkit-line-clamp: 3;

				.dark-mode & {
					color: var(--text-color-regular);
				}
			}
		}
	}

	div.underBar {
		height: 150rpx;
	}

	.changeButton {
		margin: 0 60rpx 20rpx 60rpx;
		background-color: #f0e4cd;
		color: #713418;
		height: 80rpx;
		line-height: 80rpx;
		text-align: center;
		font-size: 30rpx;
		border-radius: 10rpx;
		transition: all .3s;

		.dark-mode & {
			background-color: #3a362d;
			color: #d1a980;
		}
	}

	.changeButton:active {
		background-color: #d1c7b3;
		transform: scale(.9, .9);

		.dark-mode & {
			background-color: #4c4639;
		}
	}
}

.theme-switch-button {
	position: fixed;
	bottom: 120rpx;
	right: 30rpx;
	z-index: 999;
	box-shadow: 0 2rpx 10rpx rgba(0, 0, 0, 0.2);
}

.fade-enter-active,
.fade-leave-active {
	transition: all .5s;
}

.fade-enter,
.fade-leave-to

/* .fade-leave-active below version 2.1.8 */
	{
	opacity: 1;
}

.list-complete-item {
	transition: all 1s;
	display: inline-block;
	margin-right: 10px;
}

.list-complete-enter,
.list-complete-leave-to

/* .list-complete-leave-active for below version 2.1.8 */
	{
	opacity: 1;
	transform: translateY(30px);
}

.list-complete-leave-active {
	position: absolute;
}

.popup {
	height: 100vh;
}

.dense-card-outer-container {
	position: relative;
	width: 100%;
	min-height: 200rpx;
	overflow: hidden;
}

.dense-card-skeleton {
	width: 100%;
	height: 480rpx;
	overflow: hidden;

	.dense-card-swiper-item {
		display: flex;
		justify-content: center;
		align-items: center;
		padding: 5rpx 0;
		height: 100%;
	}

	.dense-card-page {
		display: flex;
		width: 100%;
		height: 100%;
		justify-content: space-between;
		padding: 0 15rpx;
	}

	.dense-card-column {
		display: flex;
		flex-direction: column;
		width: 48%;
		height: 100%;
	}

	.dense-card-item {
		display: flex;
		width: 100%;
		margin-top: 10rpx;
		margin-bottom: 20rpx;
		align-items: center;
		position: relative;
	}

	.skeleton-rank {
		position: absolute;
		left: 10rpx;
		top: 0;
		width: 40rpx;
		height: 40rpx;
		background: #e0e0e0;
		border-radius: 5rpx;
		overflow: hidden;
		&::after {
			content: '';
			position: absolute;
			inset: 0;
			background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.5), transparent);
			animation: skeleton-shimmer 1.2s ease-in-out infinite;
		}
		.dark-mode & {
			background: rgba(255, 255, 255, 0.15);
		}
	}

	.skeleton-cover {
		width: 105rpx;
		height: 140rpx;
		background: #e0e0e0;
		border-radius: 8rpx;
		flex-shrink: 0;
		margin-left: 10rpx;
		position: relative;
		overflow: hidden;
		&::after {
			content: '';
			position: absolute;
			inset: 0;
			background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.5), transparent);
			animation: skeleton-shimmer 1.2s ease-in-out infinite;
		}
		.dark-mode & {
			background: rgba(255, 255, 255, 0.15);
		}
	}

	.skeleton-info {
		flex: 1;
		margin-left: 20rpx;
		overflow: hidden;
	}

	.skeleton-title {
		height: 92rpx;
		background: #e0e0e0;
		border-radius: 6rpx;
		margin-bottom: 10rpx;
		position: relative;
		overflow: hidden;
		&::after {
			content: '';
			position: absolute;
			inset: 0;
			background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.5), transparent);
			animation: skeleton-shimmer 1.2s ease-in-out infinite;
		}
		.dark-mode & {
			background: rgba(255, 255, 255, 0.15);
		}
	}

	.skeleton-author {
		height: 30rpx;
		width: 60%;
		background: #e0e0e0;
		border-radius: 6rpx;
		position: relative;
		overflow: hidden;
		&::after {
			content: '';
			position: absolute;
			inset: 0;
			background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.5), transparent);
			animation: skeleton-shimmer 1.2s ease-in-out infinite;
		}
		.dark-mode & {
			background: rgba(255, 255, 255, 0.15);
		}
	}
}

@keyframes skeleton-shimmer {
	to {
		transform: translateX(100%);
	}
}

.dense-card-swiper {
	width: 100%;
	height: 520rpx;
	margin: 10rpx 0;
}

.dense-card-swiper-item {
	display: flex;
	justify-content: center;
	align-items: center;
	padding: 5rpx 0;
}

.dense-card-page {
	display: flex;
	width: 100%;
	justify-content: space-between;
	padding: 0 15rpx;
}

.dense-card-column {
	display: flex;
	flex-direction: column;
	width: 48%;
}

.dense-card-item {
	display: flex;
	width: 100%;
	margin-top: 10rpx;
	margin-bottom: 20rpx;
	align-items: center;
	position: relative;

	.dense-card-rank {
		position: absolute;
		left: 10rpx;
		top: 0;
		width: 40rpx;
		height: 40rpx;
		line-height: 40rpx;
		text-align: center;
		font-size: 28rpx;
		color: #ffffff;
		font-weight: bold;
		background-color: #999999;
		border-radius: 5rpx;
		margin-right: 15rpx;
	}

	.rank-top {
		background: linear-gradient(135deg, #FF6B00, #FFAE00);
		box-shadow: 0 2px 4px rgba(255, 107, 0, 0.3);
	}

	.dense-card-cover {
		width: 105rpx;
		height: 140rpx;
		border-radius: 8rpx;
		flex-shrink: 0;
		margin-left: 10rpx;
	}

	.dense-card-info {
		flex: 1;
		margin-left: 20rpx;
		overflow: hidden;

		.dense-card-title {
			height: 92rpx;
			font-size: 32rpx;
			color: rgb(45, 45, 45);
			font-weight: bold;
			margin-bottom: 10rpx;
			width: 100%;
			overflow: hidden;
			display: -webkit-box;
			font-weight: bold;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 2;
			text-overflow: ellipsis;

			.dark-mode & {
				color: var(--text-color-primary);
			}
		}

		.dense-card-author {
			font-size: 28rpx;
			color: rgb(142, 130, 109);
			width: 100%;
			overflow: hidden;
			white-space: nowrap;
			text-overflow: ellipsis;

			.dark-mode & {
				color: var(--text-color-regular);
			}
		}
	}
}

.dense-card-container::-webkit-scrollbar {
	display: none;
}

.manga-cover-badge {
	position: absolute;
	left: 14rpx;
	bottom: 5rpx;
	z-index: 1;
	padding: 2rpx 9rpx;
	border-radius: 6rpx;
	background: rgba(178, 64, 18, 0.94);
	color: #fff;
	font-size: 19rpx;
	font-weight: 600;
	line-height: 30rpx;
	pointer-events: none;
}

.books > .manga-cover-badge {
	left: 18rpx;
	bottom: 16rpx;
	font-size: 21rpx;
	line-height: 34rpx;
}

/* 世界书籍角标：与漫画角标同款布局，金棕配色区分 */
.world-cover-badge {
	position: absolute;
	left: 14rpx;
	bottom: 5rpx;
	z-index: 1;
	padding: 2rpx 9rpx;
	border-radius: 6rpx;
	background: rgba(184, 134, 11, 0.94);
	color: #fff;
	font-size: 19rpx;
	font-weight: 600;
	line-height: 30rpx;
	pointer-events: none;
}

.books > .world-cover-badge {
	left: 18rpx;
	bottom: 16rpx;
	font-size: 21rpx;
	line-height: 34rpx;
}

.title-with-haycraft {
	display: flex !important;
	align-items: center;
	min-width: 0;
	-webkit-line-clamp: unset !important;
}

.book-title-text {
	min-width: 0;
	flex: 0 1 auto;
	max-width: calc(100% - 44rpx);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.dense-card-title.title-with-haycraft {
	align-items: flex-start;
}

.dense-title-text {
	min-width: 0;
	flex: 0 1 auto;
	width: fit-content;
	max-width: calc(100% - 36rpx);
	overflow: hidden;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	text-overflow: ellipsis;
	line-height: 42rpx;
}

.dense-haycraft-mark {
	align-self: flex-start;
	margin-top: 5rpx;
}

.appRecommendInfo{
	display: flex;
	justify-content: center;
	align-items: center;
	margin: 10px;
	background-color: #F9FAF8;
	height: 150rpx;
	border-radius: 20rpx;
	border: 1px solid #D9D9D9;
	.left{
		font-size: 30rpx;
		color: rgb(45, 45, 45);
		font-weight: bold;
		margin-bottom: 10rpx;
		width: 100%;
		font-weight: bold;
		margin-left: 40rpx;
		.desc{
			margin: 5rpx 0;
		}
	}
	.right{
		img{
			height: 150rpx;
		}
	}
}

@keyframes card-refresh {
	from {
		opacity: 0.55;
		transform: translateY(18rpx) scale(0.98);
	}
	to {
		opacity: 1;
		transform: translateY(0) scale(1);
	}
}

.clickable {
	position: relative;
	overflow: hidden;
	cursor: pointer;
	transition: transform 0.2s ease;

	&::after {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: 100%;
		height: 100%;
		background: rgba(0, 0, 0, 0.1);
		border-radius: inherit;
		transform: translate(-50%, -50%) scale(0);
		opacity: 0;
		transition: all 0.3s ease;
		pointer-events: none;
	}

	&:active::after {
		transform: translate(-50%, -50%) scale(1);
		opacity: 1;
	}

	&:active {
		transform: scale(0.98);
	}
}

.search-input-wrapper {
	&.clickable:active {
		background: rgba(0, 0, 0, 0.05);
	}

	.dark-mode &.clickable:active {
		background: rgba(255, 255, 255, 0.05);
	}
}

.messageIcon {
	&.clickable:active {
		opacity: 0.6;
	}
}

.appRecommendInfo {
	&.clickable:active {
		opacity: 0.8;
		transform: scale(0.98);
	}
}

.head {
	&.clickable:active {
		opacity: 0.8;
	}
}

.books {
	&.clickable:active {
		transform: scale(0.98);
		box-shadow: 0 1rpx 4rpx rgba(0, 0, 0, 0.12);

		.dark-mode & {
			box-shadow: 0 1rpx 4rpx rgba(0, 0, 0, 0.4);
		}
	}
}

.dense-card-item {
	&.clickable:active {
		transform: scale(0.98);
		opacity: 0.9;
	}
}
</style>
