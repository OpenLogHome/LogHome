import Vue from 'vue/dist/vue.esm.js';
import VueI18n from 'vue-i18n';
import Report from './Report.vue';
import zh from './i18n/zh-CN.json';
import en from './i18n/en.json';
import './shell.css';
Vue.config.productionTip=false;
Vue.use(VueI18n);
function normalize(value){if(typeof value==='string')return value.replace(/\{\{(\w+)\}\}/g,'{$1}');if(value&&typeof value==='object')for(const k of Object.keys(value))value[k]=normalize(value[k]);return value;}
const i18n=new VueI18n({locale:'zh-CN',fallbackLocale:'zh-CN',messages:{'zh-CN':normalize(zh),en:normalize(en)}});
let app,session,initialized=false,stopped=false,parentOrigin=null;
const base=new URL('./',location.href);
const host=document.getElementById('status');
function status(message,error=false){host.textContent=message;host.hidden=!message;host.classList.toggle('error',error);}
function send(type,extra={}){if(window.parent!==window)window.parent.postMessage({namespace:'loghome-miniapp',version:1,type,...extra},parentOrigin&&parentOrigin!=='null'?parentOrigin:'*');}
async function api(route,options={}){const res=await fetch(new URL('api/'+route,base),{...options,headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session.token}:{}),...options.headers}});const data=await res.json();if(!res.ok){const error=new Error(data.error||'请求失败');error.status=res.status;throw error;}return data;}
function environment(data){if(!app)return;app.dark=data.theme==='dark';document.documentElement.classList.toggle('dark-mode',app.dark);i18n.locale=data.locale==='en'?'en':'zh-CN';for(const key of ['top','bottom'])document.documentElement.style.setProperty('--loghome-safe-'+key,Math.max(0,Number(data.safeArea?.[key])||0)+'px');}
async function init(data){
 if(initialized)return;initialized=true;
 status('正在验证原木账号…');
 try{
  send('loading',{step:0,total:3});
  session=await api('session',{method:'POST',body:JSON.stringify({crossSiteToken:data.crossSiteToken})});
  send('loading',{step:1,total:3});
  status('正在翻阅你的年轮…');
  const params=new URLSearchParams(location.hash.slice(1));
  const yearParam=Number(params.get('year')||new URLSearchParams(location.search).get('year'));
  const year=Number.isInteger(yearParam)&&yearParam>=2020&&yearParam<=new Date().getFullYear()?yearParam:new Date().getFullYear();
  const report=await api('report?year='+year);
  send('loading',{step:2,total:3});
  app=new Vue({i18n,data:{dark:false,report,year,userName:session.user.name},render:h=>h(Report,{ref:'report'})}).$mount('#app');
  environment(data);status('');send('loaded');
 }catch(e){stopped=true;status('无法打开年度报告：'+e.message+'。请从原木重新打开。',true);send('error',{message:e.message});}
}
(async()=>{try{
 const config=await api('config');
 window.addEventListener('message',async e=>{
  const m=e.data;if(e.source!==window.parent||!config.allowedParents.includes(e.origin)||m?.namespace!=='loghome-miniapp'||m.version!==1)return;
  if(parentOrigin&&e.origin!==parentOrigin)return;parentOrigin=e.origin;
  if(m.type==='init')return init(m);
  if(m.type==='environment')environment(m);
  if(m.type==='pause')app?.$refs.report?.setPaused(true);
  if(m.type==='resume'&&!stopped)app?.$refs.report?.setPaused(false);
  if(m.type==='close'||m.type==='back'){
   if(m.type==='back'&&app?.$refs.report?.closeOverlay())return send('back-result',{requestId:m.requestId,consumed:true});
   app?.$refs.report?.setPaused(true);
   send('close-ready',{requestId:m.requestId});
  }
 });
 const params=new URLSearchParams(location.hash.slice(1));const ticket=params.get('ticket');
 if(window.parent===window&&ticket){
  const search=new URLSearchParams(location.search);
  if(params.get('year')&&!search.has('year'))search.set('year',params.get('year'));
  history.replaceState(null,'',location.pathname+(search.toString()?'?'+search.toString():''));
  await init({crossSiteToken:ticket,theme:params.get('theme'),locale:params.get('locale')});
 }
 else{status(window.parent===window?'请从原木社区打开年度报告。':'正在连接原木社区…');send('ready');}
}catch(e){status('报告服务暂不可用：'+e.message,true);}})();
window.addEventListener('pagehide',()=>{app?.$refs.report?.setPaused(true);});
document.addEventListener('visibilitychange',()=>{app?.$refs.report?.setPaused(document.hidden);});