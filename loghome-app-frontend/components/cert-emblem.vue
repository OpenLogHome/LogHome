<template>
	<view class="cert-emblem" :class="'emblem-' + emblemVariant">
		<img class="emblem-icon" :src="'./static/cert-emblems/' + emblemVariant + '.png'"
			:alt="$t('library.bookInCase.certification.' + emblemVariant)" width="16" height="16" />
	</view>
</template>

<script>
const VARIANTS = ['gold', 'silver', 'bronze', 'green', 'blue', 'purple', 'ender'];

export default {
	name: 'CertEmblem',
	props: {
		variant: {
			type: String,
			default: 'gold'
		}
	},
	computed: {
		emblemVariant() {
			return VARIANTS.includes(this.variant) ? this.variant : 'gold';
		}
	}
};
</script>

<style scoped>
.cert-emblem {
	--em-edge: #d4a017;
	--em-fill: #302209;
	position: absolute;
	top: 0;
	left: 0;
	z-index: 2;
	display: flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	width: 62rpx;
	height: 54rpx;
	padding: 0 6rpx 3rpx 0;
	border-top-left-radius: 4rpx;
	background: var(--em-edge);
	clip-path: polygon(0 0, 100% 0, 100% calc(100% - 12rpx),
		calc(100% - 4rpx) calc(100% - 12rpx), calc(100% - 4rpx) calc(100% - 8rpx),
		calc(100% - 8rpx) calc(100% - 8rpx), calc(100% - 8rpx) calc(100% - 4rpx),
		calc(100% - 12rpx) calc(100% - 4rpx), calc(100% - 12rpx) 100%, 0 100%);
	pointer-events: none;
}

.cert-emblem::before {
	content: '';
	position: absolute;
	inset: 0 2rpx 2rpx 0;
	border-top-left-radius: inherit;
	background: var(--em-fill);
	clip-path: inherit;
}

.emblem-icon {
	position: relative;
	display: block;
	width: 40rpx;
	height: 40rpx;
	image-rendering: pixelated;
}

.emblem-silver {
	--em-edge: #9aa4ad;
	--em-fill: #252e3b;
}

.emblem-bronze {
	--em-edge: #b06a2a;
	--em-fill: #392016;
}

.emblem-green {
	--em-edge: #2f9e44;
	--em-fill: #182f20;
}

.emblem-blue {
	--em-edge: #2f7fd4;
	--em-fill: #152c49;
}

.emblem-purple {
	--em-edge: #7048e8;
	--em-fill: #2d2049;
}

.emblem-ender {
	--em-edge: #8a5cf6;
	--em-fill: #221833;
}
</style>
