<template>
	<view class="outer" v-dark>
		<div class="lost" v-show="lostArticle">
			<img src="../../static/faces/sad.png" alt="" class="icon"/>
			<p class="des">{{ $t('reader.article.chapterLost') }}</p>
			<div class="button" @click="gotoAllArticles">{{ $t('reader.article.viewOtherChapters') }}</div>
		</div>
	</view>
</template>

<script>
	import axios from 'axios'
	import { isOffline, isConnectivityError } from '../../lib/connectivity.js'
	import { getReaderArticle } from '../../lib/offlineReader.js'
	export default {
		data() {
			return {
				articleId: -1,
				history: 0,
				isDirectJump: 0,
				lostArticle: false,
				novelId: 0
			}
		},
		async onShow() {
			uni.showLoading({
				title: this.$t('common.loading')
			});
			let _this = this;
			console.log(this.articleId)
			if (this.articleId) {
				const tryLocal = async () => {
					const article = await getReaderArticle(this.$baseUrl, this.articleId, { localOnly: true }).catch(() => null);
					if (!article) {
						this.lostArticle = true;
						return;
					}
					uni.redirectTo({ url: './article_rich?noneAnimation=1&local=1&id=' + article.article_id });
				};
				if (isOffline()) {
					await tryLocal();
					uni.hideLoading();
					return;
				}
				axios.get(this.$baseUrl + '/articles/get_article_info?id=' + this.articleId).then((res) => {
					let article = res.data[0];
					let waitTime = this.isDirectJump ? 0 : 400;
					setTimeout(() => {
						uni.redirectTo({
							url: "./article_rich?noneAnimation=1&id=" + article.article_id
						})
					}, waitTime);
				}).catch(async error => {
					if (isConnectivityError(error)) await tryLocal();
					else _this.lostArticle = true;
				}).then(function() {
					uni.hideLoading();
				})
			} else {
				uni.showToast({
					title: this.$t('reader.article.chapterLost'),
					icon: 'none',
					duration: 2000
				});
			}
		},
		onLoad(params) {
			this.articleId = params.id;
			this.novelId = params.novelId;
			this.isDirectJump = params.isDirectJump;
		},
		methods: {
			gotoAllArticles() {
				uni.navigateTo({
					url: "./allArticles?id=" + this.novelId
				})
			},
		}
	}
</script>

<style lang="scss" scoped>
	.outer {
		min-height: 100vh;
		background: var(--background-color-secondary);
		color: var(--text-color-primary);

		.lost {
			height: calc(100vh - 44px);
			display: flex;
			flex-direction: column;
			justify-content: center;
			align-items: center;

			.icon {
				width: 200rpx;
			}

			p.des {
				margin: 30rpx;
				font-size: 40rpx;
			}

			.button {
				height: 40px;
				width: 40vw;
				margin-top: 15px;
				margin-left: 10px;
				margin-right: 10px;
				font-size: 16px;
				font-weight: bold;
				line-height: 38px;
				border-radius: 5px;
				color: #ffffff;
				background-color: rgb(234, 112, 52);
				text-align: center;
			}

			.button:active {
				background-color: rgb(234, 171, 11);
			}
		}
	}
</style>
