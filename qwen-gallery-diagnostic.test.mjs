import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {SAVED_GALLERY_HOST} from './preview-saved-gallery.mjs';
import {QWEN_IMAGE,QWEN_MODEL,inspectQwenGallery} from './qwen-gallery-analysis.mjs';
import {previewSavedQwen,QWEN_ASIN} from './preview-saved-qwen.mjs';

const sql=new DatabaseSync(':memory:');for(const f of ['schema.sql','fixture-report-schema.sql'])sql.exec(await readFile(new URL(f,import.meta.url),'utf8'));
const db={prepare(q){let v=[];return{bind(...x){v=x;return this},async first(){return sql.prepare(q).get(...v)??null},async all(){return{results:sql.prepare(q).all(...v)}},async run(){return sql.prepare(q).run(...v)}}}};
const now=Date.now();const source={asin:QWEN_ASIN,marketplace:'US',listingCapturedAt:now-100,title:'Public listing',email:'private@example.com',imageUrls:['https://m.media-amazon.com/images/I/a.jpg','https://m.media-amazon.com/images/I/b.jpg',QWEN_IMAGE]};
sql.prepare("INSERT INTO listing_cache VALUES(?,'US','10001',?,?)").run(QWEN_ASIN,JSON.stringify(source),now+60000);
const issuer='https://team.cloudflareaccess.com',audience='qwen-test';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey);publicKey.kid='test';publicKey.use='sig';
const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url');const unsigned=b({alg:'RS256',kid:'test'})+'.'+b({iss:issuer,aud:[audience],exp:Math.floor(now/1000)+600});
const token=unsigned+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(unsigned))).toString('base64url');
const env={PREVIEW_DISABLED:'true',PREVIEW_QWEN_TEST:'true',PREVIEW_QWEN_FREE_PLAN_VERIFIED:'true',ACCESS_ISSUER:issuer,ACCESS_AUDIENCE:audience,AUDIT_DB:db,CF_AI_MONTHLY_CAP:'100',AI:{async run(model,body){modelCalls++;assert.equal(model,QWEN_MODEL);assert.equal(body.messages[0].content[1].type,'image_url');assert.match(body.messages[0].content[1].image_url.url,/^data:image\/jpeg;base64,/);assert.doesNotMatch(JSON.stringify(body),/private@example\.com/);return{response:JSON.stringify({findings:[]})}}}};
const req=(host=SAVED_GALLERY_HOST,auth=true,suffix='')=>new Request(`https://${host}/team/test-saved-qwen?asin=${QWEN_ASIN}&image=3${suffix}`,{headers:auth?{'Cf-Access-Jwt-Assertion':token}:{}});
const original=globalThis.fetch;let modelCalls=0,imageCalls=0;
globalThis.fetch=async(url,options={})=>{url=String(url);if(url===issuer+'/cdn-cgi/access/certs')return Response.json({keys:[publicKey]});if(url===QWEN_IMAGE){imageCalls++;assert.equal(options.redirect,'manual');return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg'}})}throw Error('Unexpected network: '+url)};
try{
 await test('only private Access-gated preview with explicit free-plan assertion is available',async()=>{
  assert.equal((await worker.fetch(req('audit.sckivar.com'),env)).status,404);
  assert.equal((await worker.fetch(req(),{...env,PREVIEW_DISABLED:'false'})).status,404);
  assert.equal((await worker.fetch(req(),{...env,PREVIEW_QWEN_FREE_PLAN_VERIFIED:'false'})).status,404);
  assert.equal((await worker.fetch(req(SAVED_GALLERY_HOST,false),env)).status,401);
  assert.equal(modelCalls,0);assert.equal(imageCalls,0);
 });
 await test('saved image gets at most one model call and never spends listing-source quota',async()=>{
  const response=await worker.fetch(req(),env);assert.equal(response.status,200);assert.equal((await response.json()).status,'completed');assert.equal(modelCalls,1);
  assert.equal((await (await worker.fetch(req(),env)).json()).status,'completed');assert.equal(modelCalls,1);assert.equal(imageCalls,1);
  assert.equal(sql.prepare("SELECT used FROM provider_usage WHERE provider='ai_cloudflare_gallery_qwen_preview'").get().used,1);
  assert.equal(sql.prepare("SELECT used FROM provider_usage WHERE provider='ai_cloudflare'").get().used,1);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM provider_usage WHERE provider IN ('serpapi','rainforest','brightdata')").get().n,0);
 });
 await test('unapproved image URLs, redirects and quota exhaustion cannot invoke model',async()=>{
  const base={enabled:true,binding:env.AI,reserve:async()=>true};const before=modelCalls;
  assert.equal((await inspectQwenGallery({...base,imageUrl:'https://evil.test/x'})).status,'unavailable');
  assert.equal((await inspectQwenGallery({...base,imageUrl:QWEN_IMAGE,imageFetch:async()=>new Response(null,{status:302,headers:{location:'https://evil.test'}})})).status,'unavailable');
  assert.equal((await inspectQwenGallery({...base,imageUrl:QWEN_IMAGE,reserve:async()=>false})).status,'allowance_unavailable');assert.equal(modelCalls,before);
  await assert.rejects(()=>previewSavedQwen({asin:'B000000000',db,store:{cachedSource:async()=>source},binding:env.AI,cloudflareCap:100,now}));
 });
 await test('provider failure stays cached and cannot be retried into a second model call',async()=>{
  const fresh=new DatabaseSync(':memory:');for(const f of ['schema.sql','fixture-report-schema.sql'])fresh.exec(await readFile(new URL(f,import.meta.url),'utf8'));
  const d={prepare(q){let v=[];return{bind(...x){v=x;return this},async first(){return fresh.prepare(q).get(...v)??null},async all(){return{results:fresh.prepare(q).all(...v)}},async run(){return fresh.prepare(q).run(...v)}}}};
  let calls=0;const params={asin:QWEN_ASIN,db:d,store:{cachedSource:async()=>source},binding:{async run(){calls++;throw Error('private error')}},cloudflareCap:1,now};
  assert.equal((await previewSavedQwen(params)).status,'unavailable');assert.equal((await previewSavedQwen(params)).status,'unavailable');assert.equal(calls,1);
  assert.equal(fresh.prepare("SELECT used FROM provider_usage WHERE provider='ai_cloudflare_gallery_qwen_preview'").get().used,1);
 });
 await test('worker returns 202, keeps work alive and exposes only Access-protected status',async()=>{
  const fresh=new DatabaseSync(':memory:');for(const f of ['schema.sql','fixture-report-schema.sql'])fresh.exec(await readFile(new URL(f,import.meta.url),'utf8'));
  fresh.prepare("INSERT INTO listing_cache VALUES(?,'US','10001',?,?)").run(QWEN_ASIN,JSON.stringify(source),now+60000);
  const d={prepare(q){let v=[];return{bind(...x){v=x;return this},async first(){return fresh.prepare(q).get(...v)??null},async all(){return{results:fresh.prepare(q).all(...v)}},async run(){return fresh.prepare(q).run(...v)}}}};
  let release,entered,waited;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
  const e={...env,AUDIT_DB:d,AI:{async run(){entered();await gate;return{response:'{"findings":[]}'}}}};
  const response=await worker.fetch(req(),e,{waitUntil(p){waited=p}});assert.equal(response.status,202);assert.equal((await response.json()).status,'in_progress');assert.ok(waited);await started;
  const status=(auth=true)=>new Request(`https://${SAVED_GALLERY_HOST}/team/test-saved-qwen-status?asin=${QWEN_ASIN}&image=3`,{headers:auth?{'Cf-Access-Jwt-Assertion':token}:{}});
  assert.equal((await worker.fetch(status(false),e)).status,401);assert.equal((await (await worker.fetch(status(),e)).json()).status,'in_progress');
  release();await waited;assert.equal((await (await worker.fetch(status(),e)).json()).status,'completed');
 });
}finally{globalThis.fetch=original}
