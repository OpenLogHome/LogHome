<script>
import axios from 'axios'
import { connection } from './lib/connectivity.js';
import { flushReadingProgress } from './lib/offlineReader.js';
import { startReaderDownloadWorker } from './lib/readerDownloadQueue.js';
import { localAccountId } from './lib/offlineSession.js';
import { getCachedFavorites, refreshFavorites } from './lib/offlineFavorites.js';
import { flushOfflineDrafts } from './lib/offlineDraftSync.js';
import h5PageAnimation from './components/h5-page-animation/';
import { getReaderMode } from './common/reader-mode.js';
import { initLanguage } from './common/lang.js';
import { OFFLINE_SHELF_TAB, offlineTabsEnabled } from './common/offline-tabs.js';
import '@/common/theme.scss';
import '@/common/tabbar.scss';
export default {
	mixins: [h5PageAnimation],
	onShow: function () {
		flushReadingProgress(this.$baseUrl);
		this.syncPendingWriterDrafts();
	},
	onHide: function () {
		console.log('App Hide')
	},
	onLaunch: function () {
		console.log('App Launch');
		getReaderMode();
		// 初始化界面语言（本地/系统偏好先应用，再异步对齐账号偏好）
		initLanguage();
		// #ifdef H5
		this.initTheme();
		this._stopReaderDownloadWorker = startReaderDownloadWorker(this.$baseUrl);
		this.setupTabbarClickEffects();
		this.$watch(offlineTabsEnabled, offline => {
			document.documentElement.classList.toggle('loghome-offline-tabs', offline);
		}, { immediate: true });
		this.$watch(() => offlineTabsEnabled() && ['/pages/library', '/pages/community/index'].includes(this.$route?.path), shouldOpenShelf => {
			if (shouldOpenShelf) uni.switchTab({ url: OFFLINE_SHELF_TAB });
		}, { immediate: true });
		this.$watch(() => connection.status, (status, previous) => {
			if (status !== 'offline' && (previous === 'offline' || !getCachedFavorites())) {
				refreshFavorites(this.$baseUrl).catch(() => {});
			}
		}, { immediate: true });
		// #endif
		this.globalLoadingDom = document.getElementById("global-loading-box");
		if (this.globalLoadingDom) {
			this.globalLoadingDom.style.visibility = "hidden";
		}
		// 覆写uni.showLoading方法
		uni.showLoading = (options) => {
			this.globalLoadingDom.style.visibility = "visible";
			setTimeout(() => {
				this.globalLoadingDom.classList.add("show");
				let callable = (func) => {
					if (typeof func == "function") {
						return func;
					}
					return () => { };
				}
				if (options.success && callable(options.success)) {
					options.success(callable(options.success));
				}
				if (options.title) {
					let titleDom = this.globalLoadingDom.querySelector(".title");
					titleDom.textContent = options.title;
				} else {
					let titleDom = this.globalLoadingDom.querySelector(".title");
					titleDom.textContent = "努力加载中";
				}
			})
		}
		uni.hideLoading = () => {
			setTimeout(() => {
				this.globalLoadingDom.classList.remove("show");
				setTimeout(() => {
					this.globalLoadingDom.style.visibility = "hidden";
				})
			}, 300);
		}
	},
	data() {
		return {
			globalLoadingDom: undefined
		}
	},
	beforeDestroy() {
		this._stopReaderDownloadWorker?.();
		window.removeEventListener('storage', this.handleOfflineSessionChange);
		document.removeEventListener('visibilitychange', this.syncPendingWriterDrafts);
		clearInterval(this._offlineDraftSyncTimer);
	},
	methods: {
		handleOfflineSessionChange(event) {
			if (event.key === 'token') {
				flushReadingProgress(this.$baseUrl);
				this.syncPendingWriterDrafts();
			}
		},
		syncPendingWriterDrafts() {
			return flushOfflineDrafts(this.$baseUrl, () => document.visibilityState !== 'hidden' &&
				!this.$route?.path?.startsWith('/pages/writers/chapterEditor'));
		},
		setupTabbarClickEffects() {
			setTimeout(() => {
				const tabbar = document.querySelector('.uni-tabbar');
				if (!tabbar) return;
				
				const items = tabbar.querySelectorAll('.uni-tabbar__item');
				items.forEach(item => {
					item.addEventListener('click', function(e) {
						const bd = this.querySelector('.uni-tabbar__bd');
						if (!bd) return;
						
						bd.style.transform = 'scale(0.9)';
						bd.style.transition = 'transform 0.15s ease-out';
						
						setTimeout(() => {
							bd.style.transform = 'scale(1)';
						}, 150);
					});
				});
			}, 500);
		},
		utc2timestamp(utc_datetime) {
			// 转为正常的时间格式 年-月-日 时:分:秒
			var T_pos = utc_datetime.indexOf('T');
			var Z_pos = utc_datetime.indexOf('Z');
			var year_month_day = utc_datetime.substr(0, T_pos);
			var hour_minute_second = utc_datetime.substr(T_pos + 1, Z_pos - T_pos - 1);
			var new_datetime = year_month_day + " " + hour_minute_second; // 2017-03-31 08:02:06

			// 处理成为时间戳
			timestamp = new Date(Date.parse(new_datetime));
			timestamp = timestamp.getTime();
			timestamp = timestamp / 1000;

			// 增加8个小时，北京时间比utc时间多八个时区
			var timestamp = timestamp + 8 * 60 * 60;
			return timestamp;
		},
		initializeHistory() {
			let readerHistory = window.localStorage.getItem("loghomeReaderHistory");
			if (readerHistory == null) {
				readerHistory = [];
				window.localStorage.setItem("loghomeReaderHistory", JSON.stringify(readerHistory));
			}
		},
		heartbeatInit() {
			//heartBeat
			let _this = this;
			// 心跳，用于保持登陆状态、同步获取最新消息
			function heartBeat() {
				if (connection.status === "offline") return;
				var baseUrl = _this.$baseUrl;
				let tk = JSON.parse(window.localStorage.getItem('token')); if (tk) tk = tk.tk;
				if (tk == null) return;
				// 1. 执行心跳设施
				axios.get(baseUrl + '/users/heartBeat', {
					timeout: 6500,
					headers: {
						'Content-Type': 'application/json',
						'Authorization': 'Bearer ' + tk
					}
				}).then((res) => {
					// 更新token
					if (res.data && res.data.token && res.data.token.tk) {
						window.localStorage.setItem('token', JSON.stringify(res.data.token));
						localAccountId();
					}

					// 获取本地消息记录中的新消息
					let curMessage = JSON.parse(window.localStorage.getItem('messages'));
					if (curMessage == null) {
						window.localStorage.setItem('messages', JSON.stringify(res.data.messages));
					} else {
						// 检查是否有新消息，如果有新消息的话，就把新消息保存到本地消息库中
						let newMessages = res.data.messages;
						if (newMessages.length > 0) {
							newMessages = newMessages.concat(curMessage);
							window.localStorage.setItem('messages', JSON.stringify(newMessages));
						}
					}

					// 2. 检查是否有未读私信
					axios.get(baseUrl + '/community/unread_messages_count', {
						headers: {
							'Content-Type': 'application/json',
							'Authorization': 'Bearer ' + tk
						}
					}).then((unreadRes) => {
						// 保存未读私信数量到本地存储
						window.localStorage.setItem('unreadPrivateMessages', unreadRes.data.count);

						// 检查本地消息库中的消息是否都被阅读过，或者是否有未读私信
						// 如果有未读消息或未读私信则使小红点亮起
						curMessage = JSON.parse(window.localStorage.getItem('messages'));
						let hasUnreadSystemMessage = false;
						for (let item of curMessage) {
							if (item.is_read == 0) {
								hasUnreadSystemMessage = true;
								break;
							}
						}

						let hasUnreadPrivateMessage = unreadRes.data.count > 0;

						if (hasUnreadSystemMessage || hasUnreadPrivateMessage) {
							uni.showTabBarRedDot({
								index: 3
							});
						} else {
							uni.hideTabBarRedDot({
								index: 3
							});
						}
					}).catch(function (error) {
						console.log('获取未读私信数量失败', error);
					});
				}).catch(function (error) {
					console.log(error);
				})
			}

			// 应用启动时立即执行一次心跳，检查登陆状态
			heartBeat();
			// 之后每30秒执行一次心跳
			setInterval(heartBeat, 30000);
		},
		updateSystemBarTheme(path) {
			const bridge = window.jsBridge;
			if (!bridge || !bridge.inApp) return;
			const dark = this.$store.state.isDarkMode || path === '/pages/readers/bookInfo';
			bridge.ready(() => bridge.setSystemUIStyle(dark ? '#252525' : '#ffffff'));
		},
		// 初始化主题模式
		initTheme() {
			const savedTheme = window.localStorage.getItem('themeMode');
			const systemDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
			const themeMode = savedTheme === 'dark' || savedTheme === 'light'
				? savedTheme
				: (systemDark ? 'dark' : 'light');
			this.applyTheme(themeMode);

			if (window.matchMedia) {
				const media = window.matchMedia('(prefers-color-scheme: dark)');
				const onSystemThemeChange = (event) => {
					if (!window.localStorage.getItem('themeMode')) {
						this.applyTheme(event.matches ? 'dark' : 'light');
					}
				};
				if (typeof media.addEventListener === 'function') {
					media.addEventListener('change', onSystemThemeChange);
				} else if (typeof media.addListener === 'function') {
					media.addListener(onSystemThemeChange);
				}
			}
		},
		applyTheme(themeMode, persist = false) {
			const normalizedTheme = themeMode === 'dark' ? 'dark' : 'light';
			const isDarkMode = normalizedTheme === 'dark';
			const nativeThemeBackground = isDarkMode ? '#252525' : '#ffffff';

			document.documentElement.classList.toggle('dark-mode', isDarkMode);
			document.body.classList.toggle('dark-mode', isDarkMode);

			this.$store.commit('updateThemeMode', normalizedTheme);
			this.$store.commit('updateDarkMode', isDarkMode);
			if (persist) {
				window.localStorage.setItem('themeMode', normalizedTheme);
				this.updateSystemBarTheme(this.$route && this.$route.path);
			}
			if (window.jsBridge && typeof window.jsBridge.rememberThemeBackground === 'function') {
				window.jsBridge.ready(() => {
					window.jsBridge.rememberThemeBackground(nativeThemeBackground).catch(() => {});
				});
			}
		},
		// 切换主题模式
		toggleTheme() {
			const nextTheme = this.$store.state.isDarkMode ? 'light' : 'dark';
			this.applyTheme(nextTheme, true);
		},
		clipboardCheckInit() {
			console.log(window.jsBridge)
			if(window.jsBridge == undefined || !window.jsBridge.inApp) {
				return;
			}
			let lastClipboardData = "";
			const _this = this;
			async function checkClipboard() {
				let newClipboardData = await window.jsBridge.getClipboardData();
				if (newClipboardData != lastClipboardData) {
					lastClipboardData = newClipboardData;
					console.log("剪贴板发生变化：", newClipboardData);
					
					// 检测是否为原木口令格式
					_this.checkShareCode(newClipboardData);
				}
			}
			setInterval(checkClipboard, 3000);
			this.$bus.$on("clipboardChange", async (data) => {
				lastClipboardData = data;
			})
		},
		checkShareCode(clipboardText) {
			if (!clipboardText) return;
			
			// 品牌词随语言变化（zh 原木社区 / en LogHome），口令格式本身不变
			const shareCodeRegex = /【[^】]+】([A-Z0-9]{8})[，,]/;
			const match = clipboardText.match(shareCodeRegex);
			
			if (match && match[1]) {
				const code = match[1];
				console.log("检测到原木口令：", code);
				
				// 检查是否与上一次解析成功的口令相同
				const lastParsedCode = window.localStorage.getItem('lastParsedShareCode');
				if (lastParsedCode === code) {
					console.log("与上一次解析成功的口令相同，跳过");
					return;
				}
				
				// 提取share_message部分（口令后面的内容）
				const codeEndIndex = match.index + match[0].length;
				const shareMessage = clipboardText.substring(codeEndIndex).trim();
				
				// 解析口令，同时传递share_message
				this.parseShareCode(code, shareMessage);
			}
		},
		parseShareCode(code, shareMessage = '') {
			uni.showLoading({
				title: '解析中...'
			});
			
			// 首先尝试解析书籍分享口令
		axios.post(this.$baseUrl + '/library/parse_share_code', {
				code: code
			}).then((res) => {
				uni.hideLoading();
				
				if (res.data.success) {
					// 解析成功，保存口令
					window.localStorage.setItem('lastParsedShareCode', code);
					const shareData = res.data.data;
					
					// 将share_message添加到shareData中
					if (shareMessage) {
						shareData.share_message = shareMessage;
					}
					
					// 显示分享内容详情弹窗
					this.showShareContentDialog(shareData);
				}
				// 书籍口令解析失败，尝试解析帖子口令
		}).catch((error) => {
			// 尝试解析帖子分享口令
			axios.post(this.$baseUrl + '/community/posts/parse_share_code', {
				code: code
			}).then((res) => {
				uni.hideLoading();
				
				if (res.data.success) {
					// 解析成功，保存口令
					window.localStorage.setItem('lastParsedShareCode', code);
					const shareData = res.data.data;
					
					// 将share_message添加到shareData中
					if (shareMessage) {
						shareData.share_message = shareMessage;
					}
					
					// 显示分享内容详情弹窗
					this.showShareContentDialog(shareData);
				}
				// 解析失败时不显示任何提示
			}).catch((postError) => {
				uni.hideLoading();
				console.error('解析口令失败:', postError);
				// 网络错误时也不显示提示
			});
		});
		},
		showShareContentDialog(shareData) {
			let shareTypeText = shareData.target_url && shareData.target_url.startsWith('/pages/readers/mangaInfo') ? '漫画' : shareData.share_type === 'book' ? '书籍' : shareData.share_type === 'post' ? '帖子' : shareData.share_type;
		let content = `分享类型：${shareTypeText}\n分享内容：${shareData.share_content}\n分享者：${shareData.share_user_name || '匿名用户'}\n使用次数：${shareData.use_count}`;
			
			// 如果有share_message，添加到内容中
			if (shareData.share_message) {
				content += `\n\n分享消息：\n${shareData.share_message}`;
			}
			
			uni.showModal({
				title: '分享内容',
				content: content,
				confirmText: '前往查看',
				cancelText: '关闭',
				success: (res) => {
					if (res.confirm && shareData.target_url) {
						// 跳转到目标页面
						this.navigateToTarget(shareData.target_url);
					}
				}
			});
		},
		navigateToTarget(targetUrl) {
			try {
				// 如果是内部页面路径，使用uni.navigateTo
				if (targetUrl.startsWith('/pages/')) {
					uni.navigateTo({
						url: targetUrl
					});
				} else {
					// 外部链接，在webview中打开
					uni.navigateTo({
						url: `/pages/apps/h5webview?url=${encodeURIComponent(targetUrl)}`
					});
				}
			} catch (error) {
				console.error('导航失败:', error);
				uni.showToast({
					title: '页面跳转失败',
					icon: 'none',
					duration: 2000
				});
			}
		},
		checkPopupPoster(path) {
			if (connection.status !== 'online') return;
			const popupBox = document.getElementById("popup-poster-box");
			if (!popupBox) return;

			axios.get(this.$baseUrl + '/app/get_popup_poster', {
				params: { url: path }
			}).then((res) => {
				const posters = res.data;
				if (posters && posters.length > 0) {
					const poster = posters[0];
					// 检查是否已展示
					let shownIds = [];
					try {
						shownIds = JSON.parse(window.localStorage.getItem('shown_popup_posters') || '[]');
					} catch (e) {
						shownIds = [];
					}
					
					if (!shownIds.includes(poster.id)) {
						// 展示海报
						const img = popupBox.querySelector(".poster-img");
						if (img) {
							img.src = poster.image_url;
							// 点击图片跳转
							img.onclick = () => {
								if (poster.target_url) {
									this.navigateToTarget(poster.target_url);
									popupBox.classList.remove("show");
									// 跳转后通常也认为展示过了
									if (!shownIds.includes(poster.id)) {
										shownIds.push(poster.id);
										window.localStorage.setItem('shown_popup_posters', JSON.stringify(shownIds));
									}
								}
							};
						}
						popupBox.classList.add("show");
						
						// 关闭逻辑
						const closeBtn = popupBox.querySelector(".close-btn");
						if (closeBtn) {
							closeBtn.onclick = (e) => {
								e.stopPropagation(); // 防止触发图片的点击事件
								popupBox.classList.remove("show");
								shownIds.push(poster.id);
								window.localStorage.setItem('shown_popup_posters', JSON.stringify(shownIds));
							};
						}
					}
				}
			}).catch(err => {
				console.log('获取弹窗海报失败', err);
			});
		}
	},
	mounted() {
		this.initializeHistory();
		this.initTheme(); // 初始化主题
		//检测是否为电脑打开
		// var os = function() {
		//     var ua = navigator.userAgent,
		//         isWindowsPhone = /(?:Windows Phone)/.test(ua),
		//         isSymbian = /(?:SymbianOS)/.test(ua) || isWindowsPhone,
		//         isAndroid = /(?:Android)/.test(ua),
		//         isFireFox = /(?:Firefox)/.test(ua),
		//         isChrome = /(?:Chrome|CriOS)/.test(ua),
		//         isTablet = /(?:iPad|PlayBook)/.test(ua) || (isAndroid && !/(?:Mobile)/.test(ua)) || (isFireFox && /(?:Tablet)/.test(ua)),
		//         isPhone = /(?:iPhone)/.test(ua) && !isTablet,
		//         isPc = !isPhone && !isAndroid && !isSymbian;
		//     return {
		//         isTablet: isTablet,
		//         isPhone: isPhone,
		//         isAndroid: isAndroid,
		//         isPc: isPc
		//     };
		// }();

		//如果是平板或手机打开则跳转到手机模式
		// if(os.isAndroid || os.isPhone) {

		// } else if(os.isTablet || os.isPc) {
		// 	let mobileRunnerEnv = sessionStorage.getItem("MobileRunnerEnv");
		// 	if(mobileRunnerEnv == undefined){
		// 		window.location.href="/pc"
		// 	}
		// }

		// 获取整站设置状态，并决定应用哪些，比如是否开启全局灰色模式等。
		axios.get(this.$baseUrl + '/app/get_site_set', { timeout: 6500 }).then((res) => {
			if (res.data.mourn == 1) {
				let bodyDOM = document.querySelector("html");
				bodyDOM.classList.add("mourn");
			}
		}).catch(() => {});

		this.$watch(() => connection.status, status => {
			if (status === 'online') {
				flushReadingProgress(this.$baseUrl);
				this.checkPopupPoster(this.$route.path);
			}
			if (status !== 'offline') this.syncPendingWriterDrafts();
		});
		if (connection.status === 'online') this.checkPopupPoster(this.$route.path);
		window.addEventListener('storage', this.handleOfflineSessionChange);
		document.addEventListener('visibilitychange', this.syncPendingWriterDrafts);
		this._offlineDraftSyncTimer = setInterval(this.syncPendingWriterDrafts, 45000);
		this.syncPendingWriterDrafts();

		// 获取顶栏状态
		this.$router.afterEach((to, from, next) => {
			if (from.path.startsWith('/pages/writers/chapterEditor')) {
				this.$nextTick(this.syncPendingWriterDrafts);
			}
			// 检查弹窗海报
			this.checkPopupPoster(to.path);

			if (window.jsBridge && window.jsBridge.inApp) {
				// setTimeout(() => {
				// 	const uniPageHead = document.querySelectorAll("uni-page-head");
				// 	for(let item of uniPageHead) {
				// 		if(!item.classList.contains("heightChanged")) {
				// 			item.style.setProperty("height", `${window.jsBridge.statusBarHeight + 44}px`, "important")
				// 			// item.style.height = item.getBoundingClientRect().height + window.jsBridge.statusBarHeight + `px`;
				// 			item.classList.add("heightChanged");
				// 			let innerUniPageHead = document.querySelector(".uni-page-head");
				// 			item.style.backgroundColor = innerUniPageHead.style.backgroundColor;
				// 			innerUniPageHead.style.transform = `translateY(${window.jsBridge.statusBarHeight}px)`;
				// 			console.log("innerUniPageHeadHeight", innerUniPageHead.getBoundingClientRect().height)
				// 			innerUniPageHead.style.setProperty("height", "44px", "important");
				// 			innerUniPageHead.style.setProperty("padding", "7px 0", "important");
				// 			document.styleSheets[0].insertRule(`.uni-page-head::before { content: ""; 
				// 												 background-color: inherit;
				// 												 height: ${window.jsBridge.statusBarHeight + 1}px;
				// 												 top: -${window.jsBridge.statusBarHeight}px}`, 0);
				// 		} //inherit
				// 	}
				// 	const pageWrapper = document.querySelectorAll("uni-page-wrapper");
				// 	for(let item of pageWrapper) {
				// 		item.style.height = item.getBoundingClientRect().height - window.jsBridge.statusBarHeight + `px`;
				// 	}
				// })
			}
			this.updateSystemBarTheme(to.path);

			if (window.sessionStorage.getItem("hideBack") == "true") {
				setTimeout(() => {
					let backBtn = document.querySelector(".uni-page-head-hd");
					console.log(backBtn, "hideBack");
					backBtn.style.display = "none";
				})
			}
		})

		window.onresize = () => {
			if (window.jsBridge && window.jsBridge.inApp) {
				// setTimeout(() => {
				// 	const pageWrapper = document.querySelectorAll("uni-page-wrapper");
				// 	for(let item of pageWrapper) {
				// 		item.style.height = window.innerHeight - 44 - window.jsBridge.statusBarHeight + `px`;
				// 	}
				// })
			}
		}

		this.heartbeatInit();
		this.clipboardCheckInit();
	}
}
</script>

<style lang="scss">

html {
	--loghome-native-safe-top: 0px;
	--loghome-native-safe-bottom: 0px;
	--loghome-safe-top: max(
		env(safe-area-inset-top, 0px),
		var(--loghome-native-safe-top)
	);
	--loghome-safe-bottom: max(
		env(safe-area-inset-bottom, 0px),
		var(--loghome-native-safe-bottom)
	);
}

/*
 * Android edge-to-edge compatibility. Modern WebViews populate env(safe-area-*),
 * while the native variables keep older WebViews and bundled engines correct.
 */
html.loghome-edge-to-edge {
	uni-page-head .uni-page-head {
		height: calc(44px + var(--loghome-safe-top)) !important;
		padding-top: calc(7px + var(--loghome-safe-top)) !important;
	}

	uni-page-head .uni-page-head ~ .uni-placeholder {
		height: calc(44px + var(--loghome-safe-top)) !important;
	}

	uni-page-head[uni-page-head-type="default"] ~ uni-page-wrapper {
		height: calc(100% - 44px - var(--loghome-safe-top)) !important;
	}
}

.loghome-safe-top {
	padding-top: var(--loghome-safe-top) !important;
}

.loghome-safe-bottom {
	padding-bottom: var(--loghome-safe-bottom) !important;
}

.loghome-fixed-safe-top {
	top: var(--loghome-safe-top) !important;
}

* {
	font-family: "Noto Sans SC", "思源黑体 CN", "Helvetica Neue", Helvetica, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "微软雅黑", Arial, sans-serif;
	-webkit-user-drag: none;
}

img {
	max-width: 100vw;
}

.el-message-box {
	width: 80vw !important;
}

.el-drawer.bookMenu {
	background-color: transparent;
}

.bookMenu section.el-drawer__body {
	background-color: #000000aa !important;
}

html.mourn {
	-webkit-filter: grayscale(100%);
	-moz-filter: grayscale(100%);
	-ms-filter: grayscale(100%);
	-o-filter: grayscale(100%);
	_filter: none;
}

@font-face {
	font-family: 'iconfont';
	src: url('./static/iconfont/iconfont.woff2?t=1720186927006') format('woff2'),
		url('./static/iconfont/iconfont.woff?t=1720186927006') format('woff'),
		url('./static/iconfont/iconfont.ttf?t=1720186927006') format('truetype');
}

.iconfont {
	font-family: "iconfont" !important;
	font-size: 16px;
	font-style: normal;
	-webkit-font-smoothing: antialiased;
	-moz-osx-font-smoothing: grayscale;
}

.popup {
	position: absolute;
	width: 100vw;
	height: 100vh;
}

/*每个页面公共css */
@import './common/aliIcon.css';
/* 自定义公共样式 */
@import './common/main.css';


/*滚动条整体粗细样式*/
// ::-webkit-scrollbar {
//     /*高宽分别对应横竖滚动条的尺寸*/
//     width: 5px;
//     height: 5px;
// 	z-index:1919810;
// }

// /*滚动条里面小方块*/
// ::-webkit-scrollbar-thumb {
//     border-radius: 0 !important;
//     box-shadow: inset 0 0 5px rgba(0, 0, 0, 0.2) !important;
// }

// /*滚动条轨道*/
// ::-webkit-scrollbar-track {
//     border-radius: 0 !important;
//     box-shadow: inset 0 0 5px rgba(0, 0, 0, 0.2) !important;
//     background: #713418 !important;
// }

//tab-bar阴影

div.uni-tabbar,
uni-page-head,
uni-page,
uni-page2 {
	box-shadow:
		0px 0px 5.3px rgba(0, 0, 0, 0.028),
		0px 0px 17.9px rgba(0, 0, 0, 0.042),
		0px 0px 80px rgba(0, 0, 0, 0.07);

}

.uni-tabbar {
	/* Keep controls above the gesture indicator while the background remains edge-to-edge. */
	padding-bottom: MAX(5px, var(--loghome-safe-bottom, 0px)) !important;
	// backdrop-filter: blur(100px) !important;
}

html.loghome-edge-to-edge uni-tabbar .uni-tabbar ~ .uni-placeholder {
	margin-bottom: var(--loghome-safe-bottom, 0px) !important;
}

.uni-page-head {
	overflow: visible !important;
	// backdrop-filter: blur(100px) !important;
}

.uni-page-head:before {
	content: "";
	display: block;
	width: 100vw;
	position: absolute;
	left: 0;
	// backdrop-filter: blur(100px) !important;
}

uni-page,
uni-page2 {
	background-color: #F2f2f2;
}

.el-container {
	display: none !important;
}

.middleBar {
	.textarea {
		.ql-editor {
			padding: 30rpx 0;
		}
	}
}

uni-actionsheet {
	z-index: 999 !important;
}

.el-drawer__wrapper {
	z-index: 998 !important;
}

.v-modal {
	z-index: 997 !important;
}

uni-modal {
	z-index: 999 !important;
}

.el-collapse.collapse2list {
	.el-collapse-item__header {
		color: var(--text-color-primary, #333333) !important;
	}
}

#global-loading-box {
	width: 200rpx;
	padding-bottom: 10rpx;
	border-radius: 40rpx;
	pointer-events: none;
	transform: translate(-50%, -50%) scale(0.8);

	.title {
		color: white;
		font-size: 22rpx;
		text-align: center;
		margin-top: 0;
		transform: translateY(-30rpx);
	}
}


#global-loading-box.show {
	opacity: 1;
	pointer-events: auto;
	transform: translate(-50%, -50%) scale(1);
}
</style>
