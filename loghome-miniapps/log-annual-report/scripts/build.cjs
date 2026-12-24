const fs=require('node:fs/promises');const path=require('node:path');const esbuild=require('esbuild');const sass=require('sass');
const root=path.resolve(__dirname,'..');
(async()=>{
 const out=path.join(root,'dist');await fs.rm(out,{recursive:true,force:true});await fs.mkdir(out,{recursive:true});
 try{await fs.cp(path.join(root,'public'),out,{recursive:true});}catch{}
 const source=await fs.readFile(path.join(root,'src/Report.vue'),'utf8');
 const styles=[...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join('\n');
 const css=sass.compileString(styles,{loadPaths:[path.join(root,'src')],silenceDeprecations:['import','global-builtin','color-functions','legacy-js-api']}).css.replace(/(-?\d*\.?\d+)rpx\b/g,(_,n)=>`calc(var(--rpx) * ${n})`);
 await fs.writeFile(path.join(out,'report.css'),css);
 await esbuild.build({entryPoints:[path.join(root,'src/main.js')],bundle:true,minify:true,outfile:path.join(out,'app.js'),define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'vue-sfc',setup(build){build.onLoad({filter:/Report\.vue$/},async args=>{const s=await fs.readFile(args.path,'utf8');const template=s.match(/<template>([\s\S]*?)<\/template>\s*<script>/)[1];const script=s.match(/<script>([\s\S]*?)<\/script>/)[1].replace('export default','const component =');return {contents:script+'\ncomponent.template='+JSON.stringify(template)+';\nexport default component;',resolveDir:path.dirname(args.path),loader:'js'};});}}]});
 await fs.writeFile(path.join(out,'index.html'),'<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#0b1420"><title>原木年度报告</title><link rel="stylesheet" href="report.css"><link rel="stylesheet" href="app.css"></head><body><div id="status">正在连接原木社区…</div><div id="app"></div><script src="app.js"></script></body></html>');
 console.log('Built annual report into dist/');
})().catch(e=>{console.error(e);process.exit(1)});