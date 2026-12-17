<template>
	<view class="content" v-dark>
		<view class="catalog-header">
			<view class="catalog-header-bar">
				<button class="catalog-icon-button catalog-back" :aria-label="$t('common.back')" @click="goBack">
					<manga-icon name="back" />
				</button>
				<text class="catalog-heading">{{ $t('titles.pages.readers.allArticles') }}</text>
				<button v-if="hasDownloadableChapters" class="catalog-download-all" :disabled="!canDownloadAll"
					@click="downloadChapters(articles)">{{ $t('offline.downloadAll') }}</button>
			</view>
		</view>
		<div class="articles-skeleton" v-if="isLoading" :aria-label="$t('reader.articleList.loadingChapters')">
			<div class="skeleton-volume-header">
				<div class="skeleton-block skeleton-volume-title"></div>
			</div>
			<div class="skeleton-chapter" v-for="index in 8" :key="index">
				<div class="skeleton-block skeleton-chapter-title" :class="`skeleton-width-${index % 3}`"></div>
			</div>
		</div>
		<nothing :msg="$t(catalogLoadError ? 'offline.loadError' : offline ? 'offline.noLocalChapters' : 'reader.articleList.noChapters')"
			v-else-if="articles.length === 0"></nothing>
		<div class="articles" ref="articlesContainer" v-else>
			<view v-if="downloadState" class="catalog-download-progress" role="status">
				<text>{{ $t(downloadWaiting ? 'offline.downloadWaiting' : 'offline.downloadProgress', downloadState) }}</text>
				<button size="mini" @tap="cancelDownloads">{{ $t('common.cancel') }}</button>
			</view>
			<view v-if="downloadMessage" class="catalog-download-feedback" role="status">{{ $t(downloadMessage) }}</view>
			<div class="volume" v-for="(volume, vIndex) in volumeList" :key="vIndex">
				<div class="volume-header" v-if="volumeList.length > 1 || !volume.isDefault">
					<div class="volume-toggle" @click="toggleVolume(vIndex)">
						<div class="volume-title">{{ volume.title }}</div>
						<uni-icons :type="volume.isExpanded ? 'bottom' : 'right'" size="16" color="#666"></uni-icons>
					</div>
					<button v-if="canDownloadVolume(volume)" class="catalog-icon-button catalog-download-action"
						:disabled="downloadBusy" :aria-label="$t('offline.downloadVolume')" :title="$t('offline.downloadVolume')"
						@click="downloadChapters(volume.chapters)">
						<manga-icon name="download" />
					</button>
				</div>
				<div class="chapter-list" v-show="volume.isExpanded">
					<view v-for="item in volume.chapters" :key="item.article_id" class="catalog-chapter-row">
						<div class="article" :class="{'is-last-read': item.article_chapter === lastReadChapter}"
							:data-chapter="item.article_chapter" @tap="openChapter(item)">
							<div class="title">{{ item.title }}</div>
							<view v-if="item.article_chapter === lastReadChapter || isDownloaded(item) || (offline && isDownloadable(item))"
								class="chapter-labels">
								<text class="last-read-tag" v-if="item.article_chapter === lastReadChapter">{{ $t('reader.articleList.readUpToHere') }}</text>
								<text v-if="isDownloaded(item)" class="chapter-offline-label">{{ $t('offline.downloaded') }}</text>
								<text v-else-if="offline && isDownloadable(item)" class="chapter-offline-label">
									{{ $t(isCached(item) ? 'offline.cached' : 'offline.notCached') }}
								</text>
							</view>
						</div>
						<button v-if="isDownloaded(item)" class="catalog-icon-button catalog-download-action" :disabled="downloadBusy"
							:aria-label="$t('offline.removeDownload')" :title="$t('offline.removeDownload')" @click="confirmRemoveDownload(item)">
							<manga-icon name="trash" />
						</button>
						<button v-else-if="!offline && isDownloadable(item)" class="catalog-icon-button catalog-download-action"
							:disabled="downloadBusy" :aria-label="$t('offline.download')" :title="$t('offline.download')" @click="downloadChapters([item])">
							<manga-icon name="download" />
						</button>
					</view>
				</div>
			</div>
		</div>
		<div class="jump-button" v-if="lastReadChapter && !isLastReadVisible" @click="scrollToLastRead">
			<uni-icons type="bottom" size="16" color="#ffffff"></uni-icons>
			<span>{{ $t('reader.articleList.jumpToProgress') }}</span>
		</div>
	</view>
</template>

<script>
import { connection } from '../../lib/connectivity.js'
import { buildReaderUrl, getReaderMode } from '../../common/reader-mode.js'
import {
	getReaderCatalog, getLocalReaderArticles, getLocalReadingProgress,
	getDownloadedArticleIds, isReaderDownloadable, removeReaderDownload, mergeReaderCatalog
} from '../../lib/offlineReader.js'
import { queueReaderDownloads, cancelReaderDownloads, watchReaderDownloads } from '../../lib/readerDownloadQueue.js'
import nothing from '../../components/nothing.vue'
import MangaIcon from '../../components/manga-icon.vue'
import darkModeMixin from '@/mixins/dark-mode.js'
export default{
	components:{
		nothing, MangaIcon
	},
	mixins: [darkModeMixin],
	data(){
		return{
			uid:0,
			articles:[],
			volumeList: [],
			lastReadChapter: null,
			isLastReadVisible: true,
			isLoading: true,
			catalogLoadError: false,
			cachedIds: [],
			downloadedIds: [],
			downloadJob: null,
			startingDownload: false
		}
	},
	computed: {
		offline() { return connection.status !== 'online'; },
		downloadState() { return this.downloadJob?.state === 'pending' ? this.downloadJob : null; },
		downloadWaiting() { return Boolean(this.downloadState?.retryAt) || connection.status === 'offline'; },
		downloadBusy() { return this.startingDownload || Boolean(this.downloadState); },
		downloadMessage() {
			return {
				complete: 'offline.downloadComplete',
				incomplete: 'offline.downloadIncomplete',
				cancelled: 'offline.downloadCancelled'
			}[this.downloadJob?.state] || '';
		},
		hasDownloadableChapters() { return this.articles.some(this.isDownloadable); },
		canDownloadAll() {
			return !this.downloadBusy && this.canDownloadVolume({ chapters: this.articles });
		}
	},
	onLoad(option) {
		this.uid = Number(option.id);
		if (!this.uid) {
			this.isLoading = false;
			return;
		}
		this.stopWatchingDownloads = watchReaderDownloads(this.uid, ({ job, downloaded }) => {
			this.downloadJob = job;
			this.downloadedIds = downloaded;
		});
		this.loadCatalog();
	},
	onShow() {
		if (!this.uid) return;
		getLocalReadingProgress(this.uid).then(progress => {
			this.lastReadChapter = Number(progress?.article_chapter) || 0;
			this.$nextTick(this.checkLastReadVisibility);
		}).catch(() => {});
	},
	onUnload() { this.stopWatchingDownloads?.(); },
	onPageScroll(e) {
		this.checkLastReadVisibility();
	},
	methods: {
		async loadCatalog() {
			try {
				const [catalog, local, downloaded] = await Promise.all([
					getReaderCatalog(this.$baseUrl, this.uid),
					getLocalReaderArticles(this.uid).catch(() => []),
					getDownloadedArticleIds(this.uid).catch(() => [])
				]);
				const catalogIds = new Set(catalog.map(article => article.article_id));
				const retained = this.offline ? local : local.filter(article => downloaded.includes(article.article_id));
				this.articles = mergeReaderCatalog(catalog, retained).map(article => ({
					...article, localCatalogOnly: !catalogIds.has(article.article_id)
				}));
				this.cachedIds = local.map(article => article.article_id);
				this.processVolumes();
			} catch (_) {
				this.catalogLoadError = true;
			} finally {
				this.isLoading = false;
				this.$nextTick(this.checkLastReadVisibility);
			}
		},
		isDownloaded(article) { return this.downloadedIds.includes(article.article_id); },
		isCached(article) { return this.cachedIds.includes(article.article_id) || this.isDownloaded(article); },
		isDownloadable: isReaderDownloadable,
		canDownloadVolume(volume) {
			return !this.offline && volume.chapters.some(article => this.isDownloadable(article) && !this.isDownloaded(article));
		},
		goBack() { uni.navigateBack(); },
		openChapter(article) {
			if (this.offline && !this.isCached(article)) {
				uni.showToast({ title: this.$t('offline.chapterUnavailable'), icon: 'none' });
				return;
			}
			uni.navigateTo({ url: buildReaderUrl(getReaderMode(), {
				articleId: article.article_id, novelId: this.uid, local: this.offline || article.localCatalogOnly
			}) });
		},
		async downloadChapters(articles) {
			if (this.offline || this.downloadBusy) return;
			this.startingDownload = true;
			try {
				await queueReaderDownloads(this.uid, articles.filter(this.isDownloadable).map(article => article.article_id));
			} catch (_) {
				uni.showToast({ title: this.$t('offline.storageError'), icon: 'none' });
			} finally {
				this.startingDownload = false;
			}
		},
		cancelDownloads() {
			cancelReaderDownloads(this.uid).catch(() => uni.showToast({ title: this.$t('offline.storageError'), icon: 'none' }));
		},
		confirmRemoveDownload(article) {
			uni.showModal({
				title: this.$t('offline.removeDownload'),
				content: this.$t('offline.removeDownloadConfirm'),
				success: async ({ confirm }) => {
					if (!confirm) return;
					try {
						await removeReaderDownload(article.article_id);
						this.cachedIds = (await getLocalReaderArticles(this.uid)).map(item => item.article_id);
					} catch (_) {
						uni.showToast({ title: this.$t('offline.storageError'), icon: 'none' });
					}
				}
			});
		},
		checkLastReadVisibility() {
			if (!this.lastReadChapter) {
				this.isLastReadVisible = true;
				return;
			}
			const targetEl = document.querySelector(`.article[data-chapter="${this.lastReadChapter}"]`);
			if (!targetEl) {
				this.isLastReadVisible = false;
				return;
			}
			const rect = targetEl.getBoundingClientRect();
			const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
			this.isLastReadVisible = rect.top >= 0 && rect.bottom <= viewportHeight;
		},
		scrollToLastRead() {
			if (!this.lastReadChapter) return;
			const targetEl = document.querySelector(`.article[data-chapter="${this.lastReadChapter}"]`);
			if (targetEl) {
				targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
			}
		},
		processVolumes() {
			let volumes = [];
			let currentVolume = {
				title: this.$t('reader.articleList.defaultVolume'),
				isDefault: true,
				isExpanded: true,
				chapters: []
			};
			let hasSpliters = false;

			this.articles.forEach(item => {
				if (item.article_type === 'spliter') {
					if (currentVolume.chapters.length > 0 || hasSpliters) {
						volumes.push(currentVolume);
					}
					currentVolume = {
						title: item.title,
						isDefault: false,
						isExpanded: true,
						chapters: []
					};
					hasSpliters = true;
				} else {
					currentVolume.chapters.push(item);
				}
			});
			// Push the last volume if it has chapters or if it's a spliter volume (even empty)
			if (currentVolume.chapters.length > 0 || hasSpliters) {
				volumes.push(currentVolume);
			} else if (volumes.length === 0) {
				// Handle empty case or just default volume
				volumes.push(currentVolume);
			}

			this.volumeList = volumes;
		},
		toggleVolume(index) {
			this.volumeList[index].isExpanded = !this.volumeList[index].isExpanded;
			this.$forceUpdate(); // Ensure view updates
		}
	}
}
</script>

<style scoped lang="less">
	.catalog-header {
		position: sticky;
		top: 0;
		z-index: 120;
		width: 100%;
		padding-top: var(--loghome-safe-top, env(safe-area-inset-top, 0px));
		background: var(--navigation-bar-background, var(--card-background));
		border-bottom: 1px solid var(--border-color-light);
	}
	.catalog-header-bar {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		align-items: center;
		min-height: 44px;
		padding: 0 8px;
	}
	.catalog-heading {
		color: var(--text-color-primary);
		font-size: 17px;
		font-weight: 600;
	}
	.catalog-icon-button, .catalog-download-all {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		margin: 0;
		padding: 0;
		min-height: 44px;
		border: 0;
		background: transparent;
		line-height: 1.2;

		&::after { border: 0; }
		&[disabled] { opacity: .45; background: transparent; }
	}
	.catalog-icon-button {
		flex: none;
		width: 44px;
		color: var(--text-color-regular);
		font-size: 18px;
	}
	.catalog-back {
		justify-self: start;
		color: var(--text-color-primary);
		font-size: 22px;
	}
	.catalog-download-all {
		justify-self: end;
		padding: 0 6px;
		color: var(--accent-text-color);
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
	}
	.catalog-chapter-row, .volume-toggle, .catalog-download-progress {
		display: flex;
		align-items: center;
	}
	.catalog-chapter-row > .article, .volume-toggle { flex: 1; min-width: 0; }
	.volume-toggle { justify-content: space-between; gap: 14rpx; }
	.catalog-chapter-row { border-bottom: 1rpx solid var(--border-color, #eeeeee); }
	.catalog-chapter-row .catalog-download-action { margin-right: 16rpx; }
	.chapter-labels { display: flex; align-items: center; flex-wrap: wrap; gap: 10rpx; }
	.chapter-offline-label { opacity: .68; font-size: 22rpx; }
	.catalog-download-progress, .catalog-download-feedback { padding: 14rpx 28rpx; }
	.catalog-download-progress { justify-content: space-between; gap: 16rpx; }
	.catalog-download-progress button { margin: 0; }

	.content {
		background-color: #ffffff;
		width:100vw;
		min-height: 100vh;
		
		&.dark-mode {
			background-color: var(--background-color-secondary);
		}
		
		.articles{
			width:100%;
			
			.volume {
				width: 100%;
				
				.volume-header {
					padding: 20rpx 35rpx;
					background-color: #f8f8f8;
					display: flex;
					justify-content: space-between;
					align-items: center;
					border-bottom: 1rpx solid #eeeeee;
					
					.volume-title {
						font-size: 30rpx;
						font-weight: bold;
						color: #666666;
					}
					
					.dark-mode & {
						background-color: #333333;
						border-bottom: 1rpx solid #444444;
						
						.volume-title {
							color: #aaaaaa;
						}
					}
				}
				
				.chapter-list {
					.article{
						box-sizing: border-box;
						min-height: 100rpx;
						padding: 16rpx 12rpx 16rpx 35rpx;
						display: flex;
						flex-direction: column;
						justify-content: center;
						gap: 6rpx;
						background-color: #ffffff;
						
						.dark-mode & {
							background-color: var(--background-color-secondary);
						}
						
						.title{
							font-size: 35rpx;
							font-weight: normal;
							color: #333333;
							line-height: 1.35;
							overflow-wrap: anywhere;
							
							.dark-mode & {
								color: var(--text-color-primary);
							}
						}
						
						.last-read-tag{
							font-size: 22rpx;
							color: #ff6600;
							background-color: #fff3e6;
							padding: 6rpx 16rpx;
							border-radius: 20rpx;
							
							.dark-mode & {
								color: #ffaa55;
								background-color: #3d2a1a;
							}
						}
						
						&.is-last-read{
							background-color: #fff8f0;
							
							.dark-mode & {
								background-color: #2d2218;
							}
						}
					}
				}
			}
		}

		.articles-skeleton {
			width: 100%;
			background-color: #ffffff;

			.skeleton-volume-header {
				height: 80rpx;
				padding: 0 35rpx;
				display: flex;
				align-items: center;
				background-color: #f8f8f8;
				border-bottom: 1rpx solid #eeeeee;
			}

			.skeleton-chapter {
				height: 100rpx;
				padding: 0 35rpx;
				display: flex;
				align-items: center;
				border-bottom: 1rpx solid #eeeeee;
				box-sizing: border-box;
			}

			.skeleton-block {
				position: relative;
				overflow: hidden;
				border-radius: 8rpx;
				background-color: #eeeeee;

				&::after {
					content: '';
					position: absolute;
					top: 0;
					left: -100%;
					width: 100%;
					height: 100%;
					background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.75), transparent);
					animation: skeleton-shimmer 1.4s ease-in-out infinite;
				}
			}

			.skeleton-volume-title {
				width: 180rpx;
				height: 28rpx;
			}

			.skeleton-chapter-title {
				width: 62%;
				height: 32rpx;
			}

			.skeleton-width-0 { width: 48%; }
			.skeleton-width-1 { width: 72%; }

			.dark-mode & {
				background-color: var(--background-color-secondary);

				.skeleton-volume-header,
				.skeleton-chapter {
					border-bottom-color: #444444;
				}

				.skeleton-volume-header {
					background-color: #333333;
				}

				.skeleton-block {
					background-color: #444444;

					&::after {
						background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.08), transparent);
					}
				}
			}
		}
		div.underBar{
			height: 150rpx
		}
	}

	@keyframes skeleton-shimmer {
		100% {
			left: 100%;
		}
	}
	.jump-button{
		position: fixed;
		bottom: 150rpx;
		right: 30rpx;
		background-color: #ff6600;
		color: #ffffff;
		padding: 16rpx 24rpx;
		border-radius: 40rpx;
		font-size: 26rpx;
		display: flex;
		align-items: center;
		gap: 8rpx;
		box-shadow: 0 4rpx 12rpx rgba(255, 102, 0, 0.4);
		z-index: 100;
		
		.dark-mode & {
			background-color: #ff8533;
			box-shadow: 0 4rpx 12rpx rgba(255, 133, 51, 0.4);
		}
	}
</style>
