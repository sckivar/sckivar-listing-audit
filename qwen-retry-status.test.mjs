import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFile} from 'node:fs/promises';
import {previewSavedQwen,savedQwenStatus,QWEN_ASIN} from './preview-saved-qwen.mjs';import {QWEN_IMAGE} from './qwen-gallery-analysis.mjs';
const now=Date.UTC(2026,10,10),source={asin:QWEN_ASIN,marketplace:'US',imageUrls:['x','y',QWEN_IMAGE]},store={cachedSource:async()=>source};
async function setup(){const sql=new DatabaseSync(':memory:');for(const f of ['schema.sql','fixture-report-schema.sql'])sql.exec(await readFile(new URL(f,import.meta.url),'utf8'));const db={prepare(q){let v=[];return{bind(...x){v=x;return this},async first(){return sql.prepare(q).get(...v)??null},async all(){return{results:sql.prepare(q).all(...v)}},async run(){return sql.prepare(q).run(...v)}}}};return{db,sql}}
const original=globalThis.fetch;globalThis.fetch=async url=>{assert.equal(String(url),QWEN_IMAGE);return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg'}})};
try{
 await test('only a stale first attempt can use the separate one-call retry; status is read-only',async()=>{
  const {sql,db}=await setup();sql.prepare('INSERT INTO provider_usage VALUES (?,?,?)').run('ai_cloudflare','2026-11',1);sql.prepare('INSERT INTO provider_usage VALUES (?,?,?)').run('ai_cloudflare_gallery_qwen_preview','2026-11',1);sql.prepare("INSERT INTO listing_jobs VALUES (?,'dispatching','old',?)").run('qwen-gallery-preview:'+QWEN_ASIN,now-181000);
  assert.deepEqual(await savedQwenStatus({asin:QWEN_ASIN,db,store,now}),{status:'stalled'});let calls=0;
  const params={asin:QWEN_ASIN,db,store,now,cloudflareCap:2,retry:true,binding:{async run(){calls++;return{response:'{"findings":[]}'}}}};
  assert.equal((await previewSavedQwen(params)).status,'completed');assert.equal((await previewSavedQwen(params)).status,'completed');assert.equal((await savedQwenStatus({asin:QWEN_ASIN,db,store,now})).status,'completed');assert.equal(calls,1);
  const read=n=>sql.prepare('SELECT used FROM provider_usage WHERE provider=?').get(n)?.used;assert.equal(read('ai_cloudflare_gallery_qwen_preview'),1);assert.equal(read('ai_cloudflare_gallery_qwen_retry'),1);assert.equal(read('ai_cloudflare'),2);
 });
 await test('a recent lease cannot be retried',async()=>{
  const {sql,db}=await setup();sql.prepare('INSERT INTO provider_usage VALUES (?,?,?)').run('ai_cloudflare_gallery_qwen_preview','2026-11',1);sql.prepare("INSERT INTO listing_jobs VALUES (?,'dispatching','old',?)").run('qwen-gallery-preview:'+QWEN_ASIN,now-1000);
  await assert.rejects(()=>previewSavedQwen({asin:QWEN_ASIN,db,store,now,cloudflareCap:2,retry:true,binding:{run(){throw Error('must not call')}}}),/Prior inspection/);
  assert.deepEqual(await savedQwenStatus({asin:QWEN_ASIN,db,store,now}),{status:'in_progress'});
 });
 await test('ordinary reload leaves a stalled marker intact; unreserved retry restores it',async()=>{
  const {sql,db}=await setup();sql.prepare('INSERT INTO provider_usage VALUES (?,?,?)').run('ai_cloudflare_gallery_qwen_preview','2026-11',1);sql.prepare("INSERT INTO listing_jobs VALUES (?,'dispatching','old',?)").run('qwen-gallery-preview:'+QWEN_ASIN,now-181000);
  const params={asin:QWEN_ASIN,db,store,now,cloudflareCap:0,binding:{run(){throw Error('must not call')}}};
  await assert.rejects(()=>previewSavedQwen(params),/Prior inspection/);assert.equal((await savedQwenStatus({asin:QWEN_ASIN,db,store,now})).status,'stalled');
  assert.equal((await previewSavedQwen({...params,retry:true})).status,'allowance_unavailable');assert.equal((await savedQwenStatus({asin:QWEN_ASIN,db,store,now})).status,'stalled');
 });
 await test('late first result cannot overwrite a later retry result',async()=>{
  const {db}=await setup();let release,entered;const firstWait=new Promise(r=>release=r),started=new Promise(r=>entered=r);let calls=0;
  const binding={async run(){calls++;if(calls===1){entered();await firstWait;return{response:'{"findings":[]}'}}return{response:JSON.stringify({findings:[{imageIndexes:[3],visibleText:[],observation:'The third image includes the product on a plain background.',suggestion:'Consider a closer view of the visible material.'}]})}}};
  const base={asin:QWEN_ASIN,db,store,binding,cloudflareCap:2};const first=previewSavedQwen({...base,now:now-181000});await started;
  const second=await previewSavedQwen({...base,now,retry:true});assert.equal(second.findings.length,1);release();await first;
  const saved=await savedQwenStatus({asin:QWEN_ASIN,db,store,now});assert.equal(saved.findings.length,1);assert.equal(calls,2);
 });
}finally{globalThis.fetch=original}
