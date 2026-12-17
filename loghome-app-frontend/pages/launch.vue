<template>
	<view>

	</view>
</template>

<script>
	import MobileDetect from "mobile-detect"
	import axios from 'axios'
	import { connection } from '../lib/connectivity.js'
	import { localAccountId } from '../lib/offlineSession.js'
	import { OFFLINE_SHELF_TAB, offlineTabsEnabled } from '../common/offline-tabs.js'
	export default {
		data() {
			return {

			};
		},
		onShow() {
			//判断数组中是否包含某字符串 
			Array.prototype.contains = function(needle) {
				for (let i = 0 ; i < this.length ; i ++) {
					if (this[i].indexOf(needle) > 0)
						return i;
				}
				return -1;
			}
			
			// 获取系统信息，包括操作系统os和设备型号model
			let device_type = navigator.userAgent; //获取userAgent信息 
			let md = new MobileDetect(device_type); //初始化mobile-detect 
			let os = md.os(); //获取系统 
			let model = "";
			if (os == "iOS") { //ios系统的处理 
				os = md.os() + md.version("iPhone");
				model = md.mobile();
			} else if (os == "AndroidOS") { //Android系统的处理 
				os = md.os() + md.version("Android");
				let sss = device_type.split(";");
				let i = sss.contains("Build/");
				if (i > -1) {
					model = sss[i].substring(0, sss[i].indexOf("Build/"));
				} else {
					let i = sss.contains(")");
					if (i > -1) {
						model = sss[i].substring(0, sss[i].indexOf(")"));
					}
				}
			}
			localAccountId();
			this.gotoLibrary();
			if (connection.status === "offline") return;
			//获取localStorage中的设备指纹
			let deviceFingerprint = localStorage.getItem("LogHomeDeviceFingerprint");
			let deviceVerifyQuery = "";
			//如果存在设备指纹，则向云端验证设备指纹合法性，包括：检查指纹是否存在、检查指纹对应的设备型号是否一致。
			if(deviceFingerprint != undefined){
				deviceVerifyQuery = "?deviceFingerprint=" + deviceFingerprint + "&os=" + os + "&model=" + model;
			} else {
				deviceVerifyQuery = "?os=" + os + "&model=" + model;
			}
			
			// 发送设备验证请求
			axios.get(this.$baseUrl + '/users/device_verify' + deviceVerifyQuery, { timeout: 5000 }).then((res) => {
				if(res.status == 202){
					localStorage.setItem("LogHomeDeviceFingerprint",res.data.newFingerprint);
					console.log("resetFingerPrint")
				}
			}).catch(() => {})
			
			
		},
		methods:{
			gotoLibrary(){
				uni.reLaunch({ url: offlineTabsEnabled() ? OFFLINE_SHELF_TAB : '/pages/library' })
			}
		}
	}
</script>

<style lang="scss">

</style>
