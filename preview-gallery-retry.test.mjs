import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {SAVED_GALLERY_HOST} from './preview-saved-gallery.mjs';
const sql=new DatabaseSync(':memory:');
for(const file of ['schema.sql','fixture-report-schema.sql'])sql.exec(await readFile(new URL('./'+file,import.meta.url),'utf8'));
const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(query).get(...args)??null},async run(){return sql.prepare(query).run(...args)},async all(){return{results:sql.prepare(query).all(...args)}}}}};
const asin='B00G49QZXM',now=Date.now();
const source={asin,marketplace:'US',listingCapturedAt:now,title:'Public title',imageUrls:['https://m.media-amazon.com/images/I/a.jpg'],email:'private@example.com'};
sql.prepare("INSERT INTO listing_cache(asin,marketplace,postal_code,payload,expires_at) VALUES(?,'US','10001',?,?)").run(asin,JSON.stringify(source),now+60000);
const issuer='https://team.cloudflareaccess.com',audience='gallery-retry';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey);publicKey.kid='test';publicKey.use='sig';
const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const unsigned=b({alg:'RS256',kid:'test'})+'.'+b({iss:issuer,aud:[audience],exp:Math.floor(now/1000)+600});
const token=unsigned+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(unsigned))).toString('base64url');
const env={PREVIEW_DISABLED:'true',PREVIEW_GALLERY_TEST:'true',ACCESS_ISSUER:issuer,ACCESS_AUDIENCE:audience,AUDIT_DB:db,GEMINI_KEY:'secret',GEMINI_MONTHLY_CAP:'2'};
const req=(suffix='',auth=true,host=SAVED_GALLERY_HOST)=>new Request(`https://${host}/team/test-saved-gallery?asin=${asin}${suffix}`,{headers:auth?{'Cf-Access-Jwt-Assertion':token}:{}});
let ai=0,images=0;const oldFetch=globalThis.fetch;
globalThis.fetch=async (url,options={})=>{
  url=String(url);
  if(url===issuer+'/cdn-cgi/access/certs')return Response.json({keys:[publicKey]});
  if(url==='https://m.media-amazon.com/images/I/a.jpg'){images++;assert.equal(options.redirect,'manual');return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg'}})}
  if(url==='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'){ai++;assert.doesNotMatch(options.body,/private@example\.com|secret/);return new Response('private provider body',{status:429,headers:{'x-secret':'secret'}})}
  throw Error('Unexpected network request: '+url);
};
try {
  const first=await (await worker.fetch(req(),env)).json();
  assert.equal(first.status,'unavailable');assert.deepEqual(first.modelDiagnostic,{outcome:'http_error',httpStatus:429});assert.equal(first.retried,false);assert.equal(ai,1);
  assert.doesNotMatch(JSON.stringify(first.modelDiagnostic),/private|secret|https?:/);
  const disabled=await (await worker.fetch(req('&retry=once'),env)).json();assert.deepEqual(disabled,first);assert.equal(ai,1,'query alone cannot enable a retry');
  const normal=await (await worker.fetch(req(),{...env,PREVIEW_GALLERY_ALLOW_SECOND_CALL:'true'})).json();assert.deepEqual(normal,first);assert.equal(ai,1,'flag alone cannot enable a retry');
  assert.equal((await worker.fetch(req('&retry=once',false),{...env,PREVIEW_GALLERY_ALLOW_SECOND_CALL:'true'})).status,401);
  assert.equal((await worker.fetch(req('&retry=once',true,'audit.sckivar.com'),{...env,PREVIEW_GALLERY_ALLOW_SECOND_CALL:'true'})).status,404);
  const insufficient=await (await worker.fetch(req('&retry=once'),{...env,PREVIEW_GALLERY_ALLOW_SECOND_CALL:'true',GEMINI_MONTHLY_CAP:'1'})).json();
  assert.equal(insufficient.status,'allowance_unavailable');assert.equal(ai,1,'shared Gemini cap is never bypassed');
  const second=await (await worker.fetch(req('&retry=once'),{...env,PREVIEW_GALLERY_ALLOW_SECOND_CALL:'true'})).json();
  assert.equal(second.status,'unavailable');assert.deepEqual(second.modelDiagnostic,{outcome:'http_error',httpStatus:429});assert.equal(second.retried,true);assert.equal(ai,2);
  const again=await (await worker.fetch(req('&retry=once'),{...env,PREVIEW_GALLERY_ALLOW_SECOND_CALL:'true'})).json();assert.deepEqual(again,second);assert.equal(ai,2,'a failed retry is cached and cannot trigger a third call');
  assert.equal(sql.prepare("SELECT used FROM provider_usage WHERE provider='ai_gemini'").get().used,2);
  assert.equal(sql.prepare("SELECT used FROM provider_usage WHERE provider='ai_gemini_gallery_preview'").get().used,2);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM provider_usage WHERE provider IN ('serpapi','rainforest','brightdata')").get().n,0);
  assert.equal(sql.prepare('SELECT payload FROM listing_cache WHERE asin=?').get(asin).payload,JSON.stringify(source));
  console.log('Gallery retry requires both explicit opt-ins, cannot exceed two monthly calls, and shares the atomic Gemini cap.');
} finally {globalThis.fetch=oldFetch}
