const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const net=require('node:net');
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
async function authorizeWithLoghome(ticket, baseUrl, options={}) {
 let base;try{base=new URL(baseUrl);}catch{throw new HttpError(503,'原木鉴权服务地址配置错误');}if(!['https:','http:'].includes(base.protocol)) throw new HttpError(503,'原木鉴权服务地址配置错误');
 const requestFetch=options.fetch||fetch;
 async function request(route,stage,requestOptions={}) {
  for(let attempt=0;attempt<2;attempt++) {
   let response;
   try {response=await requestFetch(new URL(route,base),{...requestOptions,redirect:'error',signal:AbortSignal.timeout(options.timeoutMs||10000)});}
   catch(error) {
    if(attempt===0)continue;
    const timeout=['TimeoutError','AbortError'].includes(error.name);
    const failure=new HttpError(timeout?504:502,timeout?'原木账号验证超时，请重新加载重试':'无法连接原木鉴权服务，请检查服务器网络和 LOGHOME_API_URL');
    failure.diagnostic={stage,code:error.cause?.code||error.name};throw failure;
   }
   if(!response.ok) {
    if(response.status>=500&&attempt===0){await response.body?.cancel();continue;}
    const failure=new HttpError([400,401,403].includes(response.status)?401:502,[400,401,403].includes(response.status)?'原木登录票据无效或已过期，请重新加载':'原木鉴权服务暂不可用，请稍后重新加载');
    failure.diagnostic={stage,upstreamStatus:response.status};throw failure;
   }
   try {return await response.json();}
   catch {const failure=new HttpError(502,'原木鉴权服务返回了无效数据，请检查 LOGHOME_API_URL');failure.diagnostic={stage,code:'INVALID_JSON'};throw failure;}
  }
 }
 const exchange=await request('/users/token_by_cross_site?token='+encodeURIComponent(ticket),'exchange');
 const token=exchange?.token?.tk;if(!token) throw new HttpError(401,'原木登录票据无效或已过期，请重新加载');
 const profile=await request('/users/userprofile','profile',{headers:{Authorization:token}});
 const id=Number(profile?.user_id);if(!Number.isSafeInteger(id)||id<=0) throw new HttpError(401,'原木账号验证失败，请重新加载');
 return {id,name:String(profile.name||'原木居民'),isAdmin:profile.is_admin===1,jwt:token};
}
function createReportServer(options={}) {
 const basePath=(options.basePath??process.env.BASE_PATH??'/log-annual-report').replace(/\/$/,'');
 const publicDir=path.resolve(options.publicDir||path.join(__dirname,'../dist'));
 const apiBase=process.env.LOGHOME_API_URL||'https://api.loghome.ink';
 const authorize=options.authorize||((ticket)=>authorizeWithLoghome(ticket,apiBase));
 const fetchReport=options.fetchReport||(async(jwt,year)=>{
  const response=await fetch(new URL('/annual-report?year='+year,apiBase),{headers:{Authorization:jwt},redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok){const failure=new HttpError(response.status===401?401:502,response.status===401?'登录已过期，请从原木重新打开':'年度报告数据暂不可用，请稍后重试');failure.diagnostic={stage:'report',upstreamStatus:response.status};throw failure;}
  return response.json();
 });
 // 头像 CDN 重定向目标不带 CORS 头，canvas 无法直接跨域读取；经同源代理转发。
 const avatarHostOk=h=>/^(?:[a-z0-9-]+\.)*(?:codesocean\.top|loghome\.ink)$/i.test(h);
 const checkAvatarUrl=current=>{
  let u;try{u=new URL(current);}catch{throw new HttpError(400,'头像地址无效');}
  if(!['http:','https:'].includes(u.protocol)||!avatarHostOk(u.hostname))throw new HttpError(403,'头像域名不在白名单');
  return u;
 };
 const fetchAvatar=options.fetchAvatar||(async(target)=>{
  let current=target;
  for(let hop=0;hop<4;hop++){
   const u=checkAvatarUrl(current);
   const response=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(20000)});
   if(response.status>=300&&response.status<400){
    const loc=response.headers.get('location');await response.body?.cancel();
    if(!loc)throw new HttpError(502,'头像重定向无效');
    current=new URL(loc,u).href;continue;
   }
   if(!response.ok)throw new HttpError(502,'头像暂不可用');
   const type=response.headers.get('content-type')||'image/jpeg';
   if(!type.startsWith('image/'))throw new HttpError(502,'头像不是图片');
   const buf=Buffer.from(await response.arrayBuffer());
   if(buf.length>8*1024*1024)throw new HttpError(502,'头像过大');
   return {type,buf};
  }
  throw new HttpError(502,'头像重定向过多');
 });
 const sessions=new Map(),tickets=new Map(),attempts=new Map(),mediaAttempts=new Map(),reportCache=new Map(),mediaCache=new Map(),mediaPending=new Map();
 let mediaCacheBytes=0;
 function allowRate(map,key,limit,now){let rate=map.get(key);if(!rate||rate.until<=now)rate={count:0,until:now+60000};rate.count++;map.set(key,rate);return rate.count<=limit;}
 function rememberMedia(key,image){const previous=mediaCache.get(key);if(previous)mediaCacheBytes-=previous.buf.length;mediaCache.set(key,{...image,expires:Date.now()+3600000});mediaCacheBytes+=image.buf.length;while(mediaCache.size>60||mediaCacheBytes>64*1024*1024){const [oldestKey,oldest]=mediaCache.entries().next().value;mediaCache.delete(oldestKey);mediaCacheBytes-=oldest.buf.length;}}
 function sendMedia(res,image){res.writeHead(200,{'Content-Type':image.type,'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'});res.end(image.buf);}
 const allowedParents=(options.allowedParents||process.env.ALLOWED_PARENT_ORIGINS||'null,https://m.loghome.ink,https://loghome.ink').split(',').map(x=>x.trim()).filter(Boolean);
 function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
 async function body(req){let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>64*1024)throw new HttpError(413,'Request too large');chunks.push(chunk);}try{const value=JSON.parse(Buffer.concat(chunks).toString());if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Expected object');return value;}catch{throw new HttpError(400,'Invalid JSON');}}
 function user(req){const token=(req.headers.authorization||'').replace(/^Bearer /,'');const session=sessions.get(token);if(!session||session.expires<Date.now()){sessions.delete(token);throw new HttpError(401,'登录已过期，请从原木重新打开');}return session;}
 const server=http.createServer(async(req,res)=>{
  try {
   const now=Date.now();for(const[k,v]of sessions)if(v.expires<now)sessions.delete(k);for(const[k,v]of tickets)if(v<now)tickets.delete(k);for(const[k,v]of attempts)if(v.until<now)attempts.delete(k);for(const[k,v]of mediaAttempts)if(v.until<now)mediaAttempts.delete(k);for(const[k,v]of reportCache)if(v.expires<now)reportCache.delete(k);for(const[k,v]of mediaCache)if(v.expires<now){mediaCache.delete(k);mediaCacheBytes-=v.buf.length;}
   const url=new URL(req.url,'http://localhost');
   if(basePath && url.pathname===basePath){res.writeHead(302,{Location:basePath+'/'});return res.end();}
   if(!url.pathname.startsWith(basePath+'/'))throw new HttpError(404,'Not found');
   const route=url.pathname.slice(basePath.length);
   if(route==='/api/config'&&req.method==='GET')return json(res,200,{allowedParents,app:'log-annual-report'});
   if(route==='/api/session'&&req.method==='POST') {
    const proxyIp=req.headers['x-real-ip'];const key=process.env.TRUST_PROXY==='1'&&typeof proxyIp==='string'&&net.isIP(proxyIp)?proxyIp:req.socket.remoteAddress;if(!allowRate(attempts,key,30,now))throw new HttpError(429,'登录尝试过于频繁，请稍后再试');
    const input=await body(req),ticket=input.crossSiteToken;
    if(typeof ticket!=='string'||!/^[a-zA-Z0-9]{8}$/.test(ticket))throw new HttpError(401,'Invalid LogHome ticket');
    const digest=crypto.createHash('sha256').update(ticket).digest('hex');if(tickets.has(digest))throw new HttpError(401,'Ticket already exchanged');tickets.set(digest,now+60000);
    const identity=await authorize(ticket);if(!Number.isSafeInteger(identity.id)||identity.id<=0)throw new HttpError(401,'Invalid account');
    const token=crypto.randomBytes(32).toString('hex'),expires=now+12*3600000;sessions.set(token,{...identity,expires});
    return json(res,200,{token,expires,user:{id:identity.id,name:identity.name}});
   }
   if(route==='/api/report'&&req.method==='GET') {
    const identity=user(req);
    const currentYear=new Date().getFullYear();
    const yearRaw=url.searchParams.get('year');
    const year=yearRaw==null?currentYear:Number(yearRaw);
    if(!Number.isInteger(year)||year<2020||year>currentYear)throw new HttpError(400,'年份无效');
    const cacheKey=identity.id+':'+year;
    const cached=reportCache.get(cacheKey);
    if(cached&&url.searchParams.get('refresh')!=='1')return json(res,200,cached.data);
    const data=await fetchReport(identity.jwt,year);
    if(reportCache.size>200)reportCache.delete(reportCache.keys().next().value);
    reportCache.set(cacheKey,{data,expires:now+5*60000});
    return json(res,200,data);
   }
   if(route==='/api/avatar'&&req.method==='GET') {
    const target=url.searchParams.get('url');
    if(!target)throw new HttpError(400,'缺少头像地址');
    const normalized=checkAvatarUrl(target).href,cached=mediaCache.get(normalized);
    if(cached&&cached.expires>now)return sendMedia(res,cached);
    let pending=mediaPending.get(normalized);
    if(!pending){
     const proxyIp=req.headers['x-real-ip'];const key=process.env.TRUST_PROXY==='1'&&typeof proxyIp==='string'&&net.isIP(proxyIp)?proxyIp:req.socket.remoteAddress;if(!allowRate(mediaAttempts,key,120,now))throw new HttpError(429,'图片请求过于频繁，请稍后再试');
     pending=Promise.resolve().then(()=>fetchAvatar(normalized));mediaPending.set(normalized,pending);
    }
    try {
     const image=await pending;
     if(mediaPending.get(normalized)===pending){mediaPending.delete(normalized);rememberMedia(normalized,image);}
     return sendMedia(res,image);
    }catch(error){if(mediaPending.get(normalized)===pending)mediaPending.delete(normalized);throw error;}
   }
   if(route.startsWith('/api/'))throw new HttpError(404,'Not found');
   if(!['GET','HEAD'].includes(req.method))throw new HttpError(405,'Method not allowed');
   const relative=decodeURIComponent(route==='/'?'/index.html':route),file=path.resolve(publicDir,'.'+relative);
   if(!file.startsWith(publicDir+path.sep))throw new HttpError(403,'Forbidden');
   let data;try{data=await fs.readFile(file);}catch{throw new HttpError(404,'Not found');}
   const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ico':'image/x-icon','.mp3':'audio/mpeg'}[path.extname(file)]||'application/octet-stream';
   res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(req.method==='HEAD'?undefined:data);
  } catch(e) {if(e.diagnostic)console.error('[log-annual-report]',JSON.stringify(e.diagnostic));else if(!e.status)console.error('[log-annual-report server]',JSON.stringify({code:e.code||e.name}));if(!res.headersSent)json(res,e.status||500,{error:e.status?e.message:'Server error'});else res.end();}
 });return server;
}
if(require.main===module){const port=Number(process.env.PORT||8792);createReportServer().listen(port,process.env.HOST||'127.0.0.1',()=>console.log(`Log Annual Report listening on ${port}`));}
module.exports={createReportServer,authorizeWithLoghome,HttpError};