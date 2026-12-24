const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {createLabRegistry, validate} = require('../bin/lab');
const {createRouter} = require('../routes/lab');
const {createRegistry} = require('../bin/miniapps');
const {register: registerAnnualReport, promote: promoteAnnualReport} = require('../scripts/register-log-annual-report.cjs');
const input = (id='log-defence') => ({id,miniappId:id,name:'测试入口',nameEn:'Test',icon:'/static/icons/lab.svg',description:'说明',descriptionEn:'Description',enabled:true,sortOrder:0});
function memory() {
  const rows = new Map(), apps = new Map([['log-defence',{id:'log-defence',name:'原木保卫战',enabled:true}],['log-miniminecraft',{id:'log-miniminecraft',name:'原木方块世界',enabled:true}]]);
  const registry = createLabRegistry(async (sql,args=[]) => {
    if(sql.startsWith('CREATE TABLE'))return {};
    if(sql.startsWith('INSERT')) {
      if(rows.has(args[0]))throw Object.assign(new Error(),{code:'ER_DUP_ENTRY'});
      const [entry_id,miniapp_id,name,name_en,icon_url,description,description_en,enabled,sort_order]=args;
      rows.set(entry_id,{entry_id,miniapp_id,name,name_en,icon_url,description,description_en,enabled,sort_order});return{affectedRows:1};
    }
    if(sql.startsWith('UPDATE')) { const [miniapp_id,name,name_en,icon_url,description,description_en,enabled,sort_order,id]=args;Object.assign(rows.get(id),{miniapp_id,name,name_en,icon_url,description,description_en,enabled,sort_order});return{affectedRows:1}; }
    if(sql.startsWith('DELETE'))return{affectedRows:rows.delete(args[0])?1:0};
    if(sql.includes('WHERE entry_id = ?'))return rows.has(args[0])?[rows.get(args[0])]:[];
    if(sql.startsWith('SELECT e.'))return [...rows.values()].filter(row=>!sql.includes('WHERE e.enabled = 1')||(row.enabled&&apps.get(row.miniapp_id).enabled)).sort((a,b)=>a.sort_order-b.sort_order||a.entry_id.localeCompare(b.entry_id)).map(row=>({...row,miniapp_name:apps.get(row.miniapp_id).name,miniapp_enabled:Number(apps.get(row.miniapp_id).enabled)}));
    throw Error('Unexpected query');
  },{all:async()=>[...apps.values()]});
  return {registry,apps};
}
test('lab rejects unsafe icons, invalid IDs and malformed metadata',()=>{
  assert.equal(validate(input()).miniappId,'log-defence');
  for(const patch of [{name:''},{id:'manage'},{miniappId:'../x'},{nameEn:'x'.repeat(81)},{description:'x'.repeat(501)},{icon:'javascript:alert(1)'},{icon:'/static/../secrets'},{icon:'https://user:pass@example.com/x'},{enabled:'true'},{sortOrder:1.5}])assert.throws(()=>validate({...input(),...patch}),e=>e.status===400);
});
test('lab remains independently curated and follows both entry and miniapp availability',async()=>{
  const {registry,apps}=memory();assert.equal((await registry.catalog()).length,0);
  await registry.save({...input(),sortOrder:20});await registry.save({...input('log-miniminecraft'),sortOrder:10});
  const listed=await registry.catalog();assert.equal(listed[0].miniappId,'log-miniminecraft');assert.equal(listed[0].nameEn,'Test');assert.equal(listed[0].productionUrl,undefined);
  await registry.save({...input('log-miniminecraft'),enabled:false},'log-miniminecraft');assert.equal((await registry.catalog()).length,1);
  apps.get('log-defence').enabled=false;assert.equal((await registry.catalog()).length,0);assert.equal((await registry.all(true)).length,2);
});
test('invalid references, duplicates, immutable IDs and missing deletes are enforced',async()=>{
  const{registry}=memory();await assert.rejects(registry.save({...input(),miniappId:'missing'}),e=>e.status===400);
  await registry.save(input());await assert.rejects(registry.save(input()),e=>e.status===409);
  await assert.rejects(registry.save({...input(),id:'new-id'},'log-defence'),e=>e.status===400);
  await registry.remove('log-defence');assert.equal((await registry.catalog()).length,0);
  await assert.rejects(registry.remove('log-defence'),e=>e.status===404);
});
test('all lab maintenance methods require admin authentication while public catalog stays read-only',async()=>{
  const{registry}=memory(),app=express();app.use(express.json());app.use('/lab',createRouter({registry,adminAuth:(req,res,next)=>req.headers.authorization==='admin'?next():res.status(401).json({message:'admin required'})}));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port+'/lab';
  try{
    for(const [method,path]of [['GET','/manage'],['POST','/manage'],['PUT','/manage/log-defence'],['DELETE','/manage/log-defence']])assert.equal((await fetch(base+path,{method,headers:{'Content-Type':'application/json'},...(method==='POST'||method==='PUT'?{body:JSON.stringify(input())}:{})})).status,401);
    assert.equal((await fetch(base+'/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'admin'},body:JSON.stringify(input())})).status,201);
    const publicResponse=await fetch(base);assert.equal(publicResponse.headers.get('cache-control'),'no-store');assert.equal((await publicResponse.json()).data.length,1);
    await fetch(base+'/manage/log-defence',{method:'PUT',headers:{'Content-Type':'application/json',Authorization:'admin'},body:JSON.stringify({...input(),enabled:false})});assert.equal((await(await fetch(base)).json()).data.length,0);
  }finally{await new Promise(r=>server.close(r));}
});
test('deleting a referenced miniapp reports a reviewable dependency error',async()=>{
  const registry=createRegistry(async sql=>{if(sql.startsWith('SHOW COLUMNS'))return[{Field:'min_client_version'}];if(sql.startsWith('DELETE'))throw Object.assign(Error(),{code:'ER_ROW_IS_REFERENCED_2'});return{};});
  await assert.rejects(registry.remove('log-defence'),e=>e.status===409&&e.message.includes('实验室入口'));
});

test('annual report registration adds a local-debug lab entry without overwriting existing configuration',async()=>{
  let app,entry;
  const miniapps={all:async()=>[],save:async value=>{app=value;return value;}};
  const lab={all:async()=>[],save:async value=>{entry=value;return value;}};
  const result=await registerAnnualReport(miniapps,lab,{});
  assert.equal(result.status,'registered');
  assert.equal(app.id,'log-annual-report');
  assert.equal(app.debugUrl,'http://127.0.0.1:8792/log-annual-report/');
  assert.equal(entry.miniappId,app.id);
  assert.equal(entry.enabled,true);

  const configuredApp={...app,name:'运营配置名称'},configuredEntry={...entry,enabled:false};
  const preserved=await registerAnnualReport(
    {all:async()=>[configuredApp],save:async()=>{throw Error('must not overwrite miniapp');}},
    {all:async()=>[configuredEntry],save:async()=>{throw Error('must not overwrite lab entry');}},
    {},
  );
  assert.equal(preserved.status,'already-registered');
  assert.equal(preserved.app,configuredApp);
  assert.equal(preserved.entry,configuredEntry);
});

test('annual report promotion adds the homepage tag and poster only once',async()=>{
  const tags=[],posters=[];
  const query=async(sql,params=[])=>{
    if(sql.startsWith('SELECT tag_id FROM library_index_tags'))return [...tags];
    if(sql.startsWith('INSERT INTO library_index_tags')){tags.push({tag_id:1,jump_url:params[3],name:params[0],icon:params[1],order:0});return{affectedRows:1};}
    if(sql.startsWith('SELECT id FROM popup_posters'))return [...posters];
    if(sql.startsWith('INSERT INTO popup_posters')){posters.push({id:1,page_url:params[0],image_url:params[1],target_url:params[2],start_time:params[3],end_time:params[4]});return{affectedRows:1};}
    throw Error('Unexpected query');
  };
  assert.deepEqual(await promoteAnnualReport(query,{}),{tag:'added',poster:'added'});
  assert.deepEqual(await promoteAnnualReport(query,{}),{tag:'already-configured',poster:'already-configured'});
  assert.equal(tags.length,1);assert.equal(posters.length,1);
  assert.equal(tags[0].jump_url,'/pages/apps/miniapp?id=log-annual-report');
  assert.equal(posters[0].page_url,'/pages/library');
  assert.equal(posters[0].target_url,tags[0].jump_url);
  assert.equal(posters[0].image_url,'https://miniapps.loghome.ink/log-annual-report/assets/promotion-2026-v1.jpg');
  assert.equal(posters[0].end_time,'2027-01-31 23:59:59');
});
