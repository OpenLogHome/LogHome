<template>
 <view class="miniapp-shell" v-dark>
  <iframe v-if="frameUrl" v-show="!error" :key="frameKey" ref="miniappFrame" class="miniapp-frame" :src="frameUrl" :title="displayName" referrerpolicy="no-referrer" allow="autoplay"></iframe>
  <view class="miniapp-capsule">
   <button class="capsule-button" :aria-label="$t('apps.miniapp.menuLabel')" @tap="showMenu"><view class="capsule-menu-icon" aria-hidden="true"><view class="capsule-dot"></view><view class="capsule-dot"></view><view class="capsule-dot"></view></view></button>
   <view class="capsule-divider"></view>
   <button class="capsule-button" :aria-label="$t('apps.miniapp.closeLabel')" @tap="requestClose('close')"><view class="capsule-close-icon" aria-hidden="true"></view></button>
  </view>
  <view v-if="(loading && !customLoading) || error" class="miniapp-status"><text>{{ error || $t('apps.miniapp.starting', { name: displayName }) }}</text><button v-if="error" @tap="reload">{{ $t('apps.miniapp.reload') }}</button></view>
 </view>
</template>
<script>
import axios from 'axios'
import darkModeMixin from '@/mixins/dark-mode.js'
import { getMiniapp } from '@/common/miniapps.js'
export default {
 mixins: [darkModeMixin],
 data() { return {miniapp:{name:'',description:''},frameUrl:'',frameKey:0,loading:true,customLoading:false,error:'',closeId:'',ready:false,closeAction:'exit'} },
 computed: {displayName(){return this.miniapp.name||this.$t('apps.miniapp.name')}},
 watch: {isDarkMode(){this.sendEnvironment()}, '$i18n.locale'(){this.sendEnvironment()}},
 async onLoad(options = {}) {
  this._miniappId=options.id
  this._message=e=>this.onMiniappMessage(e);window.addEventListener('message',this._message)
  this._back=e=>{e.preventDefault();this.requestClose('back')};window.addEventListener('loghomeNativeBack',this._back)
  this._visibility=()=>this.send(document.hidden?'pause':'resume');document.addEventListener('visibilitychange',this._visibility)
  let url
  try {this.miniapp=await getMiniapp(options.id,this.$baseUrl);if(this._unloaded)return;url=new URL(this.miniapp.url);if(!['https:','http:'].includes(url.protocol))throw new Error(this.$t('apps.miniapp.httpsRequired'));this.frameUrl=url.href;this._origin=url.origin;}catch(e){this.loading=false;this.error=this.$t('apps.miniapp.configUnavailable');return;}
  this.startLoadingTimeout()
 },
 onShow(){this.send('resume');this.sendEnvironment()},
 onHide(){this.send('pause')},
 onUnload(){this._unloaded=true;window.removeEventListener('message',this._message);window.removeEventListener('loghomeNativeBack',this._back);document.removeEventListener('visibilitychange',this._visibility);clearTimeout(this._loadTimer);clearTimeout(this._closeTimer)},
 onBackPress(){if(this._exiting)return false;this.requestClose('back');return true},
 methods: {
  startLoadingTimeout(){clearTimeout(this._loadTimer);this._loadTimer=setTimeout(()=>{if(this.loading)this.error=this.$t('apps.miniapp.loadTimeout')},this.customLoading?120000:45000)},
  send(type,extra={}) {const frame=this.$refs.miniappFrame;if(frame&&frame.contentWindow)frame.contentWindow.postMessage({namespace:'loghome-miniapp',version:1,type,...extra},this._origin)},
  environment(){const style=getComputedStyle(document.documentElement);return {theme:this.isDarkMode?'dark':'light',locale:this.$i18n.locale,safeArea:{top:parseFloat(style.getPropertyValue('--loghome-safe-top'))||parseFloat(style.getPropertyValue('--loghome-native-safe-top'))||0,bottom:parseFloat(style.getPropertyValue('--loghome-safe-bottom'))||0}}},
  sendEnvironment(){if(this.ready)this.send('environment',this.environment())},
  async onMiniappMessage(e){
   const frame=this.$refs.miniappFrame,m=e.data;if(!frame||e.source!==frame.contentWindow||e.origin!==this._origin||m?.namespace!=='loghome-miniapp'||m.version!==1)return
   if(m.type==='loading'&&this.loading&&Number.isInteger(m.step)&&m.step>=0&&m.step<m.total&&m.total<=20){this.customLoading=true;this.startLoadingTimeout()}
   if(m.type==='ready'){
    if(this._authenticating)return;this._authenticating=true;const key=this.frameKey
    try{const token=JSON.parse(window.localStorage.getItem('token')||'null');if(!token?.tk)throw new Error(this.$t('apps.miniapp.loginRequired'));const res=await axios.get(this.$baseUrl+'/users/generate_cross_site_token',{headers:{Authorization:token.tk}});if(!res.data?.crossSiteToken)throw new Error(this.$t('apps.miniapp.ticketFailed'));if(key!==this.frameKey)return;this.ready=true;this.send('init',{crossSiteToken:res.data.crossSiteToken,...this.environment()});}
    catch(err){if(key===this.frameKey)this.error=err.message||this.$t('apps.miniapp.authFailed')}finally{this._authenticating=false}
   }
   if(m.type==='loaded'){this.loading=false;this.error='';clearTimeout(this._loadTimer)}
   if(m.type==='error'){this.loading=false;this.error=m.message||this.$t('apps.miniapp.startFailed');clearTimeout(this._loadTimer)}
   if(m.requestId&&m.requestId===this.closeId){if(m.type==='close-ready'){clearTimeout(this._closeTimer);this.closeId='';if(this.closeAction==='reload')this.reload();else this.exitMiniapp()}else if(m.type==='back-result'){clearTimeout(this._closeTimer);this.closeId=''}else if(m.type==='close-failed'){clearTimeout(this._closeTimer);this.confirmForceClose()}}
  },
  exitMiniapp(){this._exiting=true;uni.navigateBack()},
  requestClose(type,action='exit'){if(this.closeId)return;this.closeAction=action;if(!this.ready||this.error){if(action==='reload')this.reload();else this.exitMiniapp();return;}this.closeId=Date.now()+':'+Math.random();this.send(type,{requestId:this.closeId});this._closeTimer=setTimeout(()=>this.confirmForceClose(),8000)},
  confirmForceClose(){uni.showModal({title:this.$t('apps.miniapp.saveUnconfirmedTitle'),content:this.$t('apps.miniapp.saveUnconfirmedContent'),confirmText:this.$t('apps.miniapp.exit'),cancelText:this.$t('apps.miniapp.wait'),success:res=>{this.closeId='';if(res.confirm)this.exitMiniapp();else{this.closeAction='exit';this.send('resume')}}})},
  async reload(){
   this.loading=true;this.customLoading=false;this.error='';
   try{
    const app=await getMiniapp(this._miniappId,this.$baseUrl);if(this._unloaded)return;
    const url=new URL(app.url);if(!['https:','http:'].includes(url.protocol))throw new Error(this.$t('apps.miniapp.httpsRequired'));
    this.miniapp=app;this.frameUrl=url.href;this._origin=url.origin;
    this.closeAction='exit';this.ready=false;this.closeId='';this.frameKey++;this.startLoadingTimeout();
   }catch(e){this.loading=false;this.error=this.$t('apps.miniapp.configUnavailable');this.frameUrl='';}
  },
  async openInBrowser(){try{await getMiniapp(this._miniappId,this.$baseUrl);if(!this.frameUrl||this.error)throw new Error(this.$t('apps.miniapp.launchFirst'));const token=JSON.parse(window.localStorage.getItem('token')||'null');if(!token?.tk)throw new Error(this.$t('apps.miniapp.loginFirst'));const res=await axios.get(this.$baseUrl+'/users/generate_cross_site_token',{headers:{Authorization:token.tk}});if(!res.data.crossSiteToken)throw new Error(this.$t('apps.miniapp.ticketFailed'));const url=new URL(this.frameUrl);url.hash=new URLSearchParams({ticket:res.data.crossSiteToken,theme:this.isDarkMode?'dark':'light',locale:this.$i18n.locale}).toString();if(window.jsBridge?.inApp)window.jsBridge.openInBrowser(url.href);else window.open(url.href,'_blank','noopener')}catch(e){uni.showToast({title:e.message,icon:'none'})}},
  showMenu(){uni.showActionSheet({itemList:[this.$t('apps.miniapp.reload'),this.$t('apps.miniapp.about',{name:this.displayName}),this.$t('apps.miniapp.openInBrowser')],success:res=>{if(res.tapIndex===0){uni.showModal({title:this.$t('apps.miniapp.reloadTitle'),content:this.$t('apps.miniapp.reloadContent'),success:r=>{if(r.confirm){this.requestClose('close','reload');}}})}if(res.tapIndex===1)uni.showModal({title:this.displayName,content:this.miniapp.description,showCancel:false});if(res.tapIndex===2)this.openInBrowser()}})}
 }
}
</script>
<style scoped lang="scss">
.miniapp-shell{position:fixed;inset:0;overflow:hidden;background:#fcf4e1;&.dark-mode{background:#171e19}}
.miniapp-frame{position:absolute;inset:0;width:100%;height:100%;border:0}
.miniapp-capsule {
 position: absolute; z-index: 10;
 right: calc(12px + env(safe-area-inset-right, 0px));
 top: calc(10px + var(--loghome-native-safe-top, var(--loghome-safe-top, 0px)));
 display: flex; align-items: center; height: 44px;
 padding: 0 2px; box-sizing: border-box; border: 1px solid rgba(39,55,44,.14);
 border-radius: 24px; background: rgba(255,255,255,.94); color: #27372c;
 box-shadow: 0 2px 8px rgba(24,35,28,.08); backdrop-filter: blur(12px);
 .dark-mode & { background: rgba(35,45,38,.94); border-color: rgba(228,236,223,.2); color: #e4ecdf; }
}
.capsule-button {
 display: flex; align-items: center; justify-content: center; flex-shrink: 0;
 margin: 0; padding: 0; width: 46px; height: 42px; min-height: 0;
 line-height: 1; border: 0; border-radius: 22px; background: transparent; color: inherit;
 &::after { border: 0; }
 &:active { background: rgba(95,119,97,.12); }
 &:focus-visible { outline: 2px solid #709779; outline-offset: -3px; }
}
.capsule-menu-icon { display: flex; align-items: center; gap: 5px; .capsule-dot { width: 4px; height: 4px; border-radius: 50%; background: currentColor; } }
.capsule-close-icon { display: flex; align-items: center; justify-content: center; width: 19px; height: 19px; box-sizing: border-box; border: 2px solid currentColor; border-radius: 50%; &::after { content: ''; width: 9px; height: 9px; border-radius: 50%; background: currentColor; } }
.capsule-divider { width: 1px; height: 18px; background: currentColor; opacity: .18; }
.miniapp-status{position:absolute;z-index:5;top:35%;left:10%;right:10%;padding:28rpx;border-radius:24rpx;text-align:center;background:#fff8e9;color:#59472e;button{margin-top:20rpx;font-size:26rpx}.dark-mode &{background:#28352b;color:#dce7d6}}
</style>
