<template>
	<view class="bookshelf-horizontal" v-dark>
		<scroll-view class="book-scroll" scroll-x="true" show-scrollbar="false">
			<view class="book-list">
				<view 
					v-for="(book, index) in sortedBooks" 
					:key="book.novel_id || index"
					class="book-item"
					@click="readBook(book.novel_id)"
				>
					<view class="book-cover-container">
						<image 
							:src="book.picUrl" 
							class="book-cover"
							mode="aspectFill"
							@error="handleImageError"
						/>
						<view class="corner-badges">
							<view v-if="book.updateInfo && book.updateInfo.has_updates" class="update-badge">
								<text class="update-text">{{ $t('library.shelf.updateChapters', { count: book.updateInfo.new_chapters_count }) }}</text>
							</view>
							<view v-if="book.shelfSource === 'history'" class="history-badge">
								<text class="update-text">{{ $t('library.shelf.historyBadge') }}</text>
							</view>
						</view>
						<!-- 类型角标：漫画 / 世界 -->
						<text v-if="isMangaWork(book)" class="type-badge manga-badge">{{ $t('library.shelf.badgeManga') }}</text>
						<text v-else-if="isWorldWork(book)" class="type-badge world-badge">{{ $t('library.shelf.badgeWorld') }}</text>
						<haycraft-mark
							v-if="isHayCraftWork(book)"
							class="bookshelf-haycraft-mark"
							size="small"
						/>
					</view>
					<!-- <text class="book-title">{{ book.name }}</text> -->
				</view>
				<!-- 查看更多按钮 -->
				<view class="more-item" @click="gotoBookcase">
					<view class="more-cover">
						<text class="more-text">{{ $t('library.shelf.viewMore') }}</text>
					</view>
					<!-- <text class="book-title">更多书籍</text> -->
				</view>
                <div class="none" style="width: 25rpx; height: 25rpx; color: transparent">.</div>
			</view>
		</scroll-view>
	</view>
</template>

<script>
import axios from 'axios'
import { isOffline } from '../lib/connectivity.js'
import { openBookshelf } from '../common/offline-tabs.js'
import { localAccountId, onlineSession, readAccountSnapshot, writeAccountSnapshot } from '../lib/offlineSession.js'
import { getCachedFavorites, refreshFavorites } from '../lib/offlineFavorites.js'
import { getOfflineReaderUrl, getLocalShelfBooks, mergeShelfHistory } from '../lib/offlineReader.js'
import { articleDB } from '../lib/db.js'
import HaycraftMark from './haycraft-mark.vue'



export default {
	name: 'BookshelfHorizontal',
	components: {
		HaycraftMark
	},
	data() {
		return {
			likedBooks: [], // 收藏的书籍
			historyBooks: [], // 阅读历史
			sortedBooks: [], // 排序后的书籍
			isOffline: false,
			updateInfo: new Map(), // 存储书籍更新信息
			loadVersion: 0
		}
	},
	mounted() {
		this.loadBooks()
	},
	methods: {
		isHayCraftWork(book) {
			return Boolean(book && (book.is_haycraft === true || Number(book.is_haycraft) === 1))
		},
		isMangaWork(book) {
			return Boolean(book && book.novel_type === 'manga')
		},
		isWorldWork(book) {
			return Boolean(book && book.novel_type === 'world')
		},
		restoreCachedBookshelf() {
			const accountId = localAccountId();
			this.likedBooks = getCachedFavorites(accountId) || [];
			this.historyBooks = readAccountSnapshot('history', accountId, []);
			const cached = readAccountSnapshot('bookshelfPreview', accountId);
			this.updateInfo = new Map(cached?.updateInfoEntries || []);
			this.sortBooksByHistory();
		},
		persistCachedBookshelf() {
			writeAccountSnapshot('bookshelfPreview', { updateInfoEntries: Array.from(this.updateInfo.entries()) });
		},
		// 加载书籍数据
		async loadBooks() {
			const loadVersion = ++this.loadVersion
			const accountId = localAccountId()
			try {
				this.isOffline = isOffline()
				this.restoreCachedBookshelf()
				// 并行获取收藏书籍和阅读历史
				await Promise.all([
					this.getLikedBooks(),
					this.getHistoryBooks()
				])
				// 检查书籍更新
				if (loadVersion !== this.loadVersion || accountId !== localAccountId()) return
				// 合并并排序书籍
				this.sortBooksByHistory()
				this.persistCachedBookshelf()
				this.updateInfo = await this.fetchBooksUpdateInfo(this.likedBooks)
				if (loadVersion !== this.loadVersion || accountId !== localAccountId()) return
				this.sortBooksByHistory()
				this.persistCachedBookshelf()
			} catch (error) {
				console.error('加载书籍失败:', error)
			}
		},
		
		// 获取收藏的书籍
		async getLikedBooks() {
			const userId = localAccountId();
			try {
				const books = await refreshFavorites(this.$baseUrl);
				if (books && userId === localAccountId()) this.likedBooks = books;
			} catch (_) {
				this.isOffline = isOffline();
			}
		},
		async getHistoryBooks() {
			const userId = localAccountId();
			const { token } = onlineSession();
			const history = readAccountSnapshot('history', userId, []);
			const localBooks = await getLocalShelfBooks(userId).catch(() => []);
			if (userId !== localAccountId()) return;
			this.historyBooks = mergeShelfHistory(history, localBooks);
			if (!token || isOffline()) return;
			try {
				const res = await axios.get(this.$baseUrl + '/library/reading_history', {
					headers: { Authorization: 'Bearer ' + token }, timeout: 6500
				});
				if (userId !== localAccountId() || !Array.isArray(res.data)) return;
				const merged = mergeShelfHistory(res.data, history);
				this.historyBooks = mergeShelfHistory(merged, localBooks);
				writeAccountSnapshot('history', merged, userId);
			} catch (_) {
				this.isOffline = isOffline();
			}
		},

		// 检查书籍更新
		async fetchBooksUpdateInfo(books = []) {
			if (this.isOffline || !Array.isArray(books) || books.length === 0) return new Map()
			
			try {
				const nextUpdateInfo = new Map()
				const booksToCheck = []
				
				for (const book of books) {
					const localArticles = await articleDB.articles
						.where('novel_id')
						.equals(book.novel_id)
						.toArray()
					
					let localLatestChapter = 0
					if (localArticles.length > 0) {
						localLatestChapter = Math.max(...localArticles.map(a => a.article_chapter || 0))
					}
					
					booksToCheck.push({
						novel_id: book.novel_id,
						latest_chapter: localLatestChapter
					})
				}
				
				if (booksToCheck.length === 0) return nextUpdateInfo
				
				const response = await axios.get(this.$baseUrl + '/library/check_novel_updates_batch', {
					params: {
						books: JSON.stringify(booksToCheck)
					}
				})
				
				if (response.data && response.data.updates) {
					response.data.updates.forEach(update => {
						if (update.has_updates) {
							nextUpdateInfo.set(update.novel_id, {
								new_chapters_count: update.new_chapters_count,
								has_updates: true,
								latest_update_time: update.latest_update_time
							})
						}
					})
				}
				
				return nextUpdateInfo
			} catch (error) {
				console.error('fetchBooksUpdateInfo failed:', error)
				return new Map()
			}
		},
		
		// 收藏优先，按阅读历史补足最多 10 本
		sortBooksByHistory() {
			let result = []
			const seenBookIds = new Set()
			
			// 创建历史书籍的映射，用于快速查找
			let historyMap = new Map()
			this.historyBooks.forEach((book, index) => {
				if (!book || !book.novel_id || historyMap.has(String(book.novel_id))) return
				historyMap.set(String(book.novel_id), {
					...book,
					historyIndex: index // 历史顺序，越小越新
				})
			})
			
			// 先添加有阅读历史的收藏书籍，按历史顺序排序
			let booksWithHistory = []
			let booksWithoutHistory = []
			let booksWithUpdates = []
			
			this.likedBooks.forEach(book => {
				if (!book || !book.novel_id || seenBookIds.has(String(book.novel_id))) return
				seenBookIds.add(String(book.novel_id))
				const updateInfo = this.updateInfo.get(book.novel_id)
				const bookWithInfo = {
					...book,
					shelfSource: 'favorite',
					updateInfo: updateInfo
				}
				
				// 如果有更新，优先排序
				if (updateInfo && updateInfo.has_updates) {
					booksWithUpdates.push(bookWithInfo)
				} else if (historyMap.has(String(book.novel_id))) {
					let historyBook = historyMap.get(String(book.novel_id))
					booksWithHistory.push({
						...bookWithInfo,
						historyIndex: historyBook.historyIndex
					})
				} else {
					booksWithoutHistory.push(bookWithInfo)
				}
			})
			
			// 按更新时间排序（更新时间越新排越前）
			booksWithUpdates.sort((a, b) => {
				const aTime = a.updateInfo?.latest_update_time ? new Date(a.updateInfo.latest_update_time) : new Date(0)
				const bTime = b.updateInfo?.latest_update_time ? new Date(b.updateInfo.latest_update_time) : new Date(0)
				return bTime - aTime
			})
			
			// 按历史顺序排序（historyIndex越小越靠前，即最近阅读的在最左侧）
			booksWithHistory.sort((a, b) => a.historyIndex - b.historyIndex)
			
			// 合并结果：有更新的在最前，然后是有历史的，最后是没历史的
			result = [...booksWithUpdates, ...booksWithHistory, ...booksWithoutHistory]

			// 历史只补充空位，不挤占收藏；同一作品在收藏和历史中只显示一次
			for (const book of this.historyBooks) {
				if (result.length >= 10) break
				if (!book || !book.novel_id || seenBookIds.has(String(book.novel_id))) continue
				seenBookIds.add(String(book.novel_id))
				result.push({ ...book, shelfSource: 'history', updateInfo: this.updateInfo.get(book.novel_id) })
			}
			
			// 限制显示数量，避免横向滚动过长
			this.sortedBooks = result.slice(0, 10)
            this.$forceUpdate();
		},
		
		// 阅读书籍
		async readBook(novel_id) {
			if (!(Number(novel_id) > 0)) return;
			if (this.isOffline || isOffline()) {
				const url = await getOfflineReaderUrl(novel_id).catch(() => '');
				uni.navigateTo({ url: url || '/pages/readers/allArticles?id=' + Number(novel_id) });
				return;
			}
			uni.navigateTo({ url: '/pages/readers/bookInfo?id=' + novel_id + '&from=bookshelf' });
		},

		// 跳转到书架页面
		gotoBookcase() {
			openBookshelf()
		},
		
		// 图片加载失败处理
		handleImageError(e) {
			console.log('图片加载失败:', e)
		}
	}
}
</script>

<style scoped lang="scss">
.bookshelf-horizontal {
	padding: 25.5rpx 0 0 25rpx;
	border-radius: 13.6rpx;
}

.section-header {
	margin-bottom: 17rpx;
}

.section-title {
	font-size: 27.2rpx;
	font-weight: 600;
	color: #333333;
	
	.dark-mode & {
		color: #ffffff;
	}
}

.book-scroll {
	width: 100%;
	height: 178.5rpx;
}

.book-list {
	display: flex;
	flex-direction: row;
	align-items: flex-start;
	gap: 17rpx;
	padding-right: 17rpx;
}

.book-item, .more-item {
	display: flex;
	flex-direction: column;
	align-items: center;
	flex-shrink: 0;
	width: 122.4rpx;
}

.book-cover-container {
	position: relative;
	width: 122.4rpx;
	height: 163.2rpx;
    transition: transform .5s;
}

.book-cover-container:active{
    transform: scale(0.95);
}

.book-cover {
	width: 100%;
	height: 100%;
	border-radius: 6.8rpx;
	background-color: #f5f5f5;
}

.corner-badges {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	z-index: 2;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 4rpx;
	width: 100%;
	box-sizing: border-box;
	pointer-events: none;
}

.update-badge, .history-badge {
	padding: 3.4rpx 6.8rpx;
	max-width: 100%;
	box-sizing: border-box;
	overflow: hidden;
}

.update-badge {
	background: linear-gradient(135deg, #ff6b6b, #ff8e8e);
}

.history-badge {
	background: rgba(76, 94, 105, 0.92);
}

.update-text {
	display: block;
	max-width: 100%;
	color: white;
	font-size: 17rpx;
	font-weight: 600;
	white-space: nowrap;
	text-overflow: ellipsis;
	overflow: hidden;
}

.bookshelf-haycraft-mark {
	position: absolute;
	right: 6.8rpx;
	bottom: 6.8rpx;
	margin-left: 0;
	z-index: 2;
	transform: scale(0.85);
	transform-origin: right bottom;
}

/* 类型角标：漫画 / 世界（与 book_in_case 的角标样式对齐） */
.type-badge {
	position: absolute;
	left: 6.8rpx;
	bottom: 6.8rpx;
	z-index: 2;
	padding: 1.7rpx 8.5rpx;
	border-radius: 5.95rpx;
	color: #fff;
	font-size: 17rpx;
	font-weight: 600;
	line-height: 27.2rpx;
	pointer-events: none;
}

.type-badge.manga-badge {
	background: rgba(178, 64, 18, 0.94);
}

.type-badge.world-badge {
	background: rgba(184, 134, 11, 0.94);
}

.more-cover {
	width: 122.4rpx;
	height: 163.2rpx;
	border-radius: 6.8rpx;
	// background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    background-color: #b2b2b2;
	display: flex;
	align-items: center;
	justify-content: center;
	box-shadow: 0 1.7rpx 6.8rpx rgba(0, 0, 0, 0.15);
}

.more-text {
	color: #ffffff;
	font-size: 23.8rpx;
	font-weight: 600;
	text-align: center;
	line-height: 1.4;
}

.book-title {
	font-size: 20.4rpx;
	color: #666666;
	text-align: center;
	margin-top: 6.8rpx;
	max-width: 122.4rpx;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	
	.dark-mode & {
		color: #cccccc;
	}
}

// 隐藏滚动条
::-webkit-scrollbar {
	display: none;
}
</style>
