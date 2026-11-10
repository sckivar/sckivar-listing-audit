import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {SAVED_GALLERY_HOST} from './preview-saved-gallery.mjs';

const sql=new DatabaseSync(':memory:');
for(const file of ['schema.sql','fixture-report-schema.sql'])sql.exec(await readFile(new URL('./'+file,import.meta.url),'utf8'));
const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(query).get(...args)??null},async run(){return sql.prepare(query).run(...args)},async all(){return{results:sql.prepare(query).all(...args)}}}}};
const asin='B0C3K374VB', now=Date.now();
const source={asin,marketplace:'US',listingCapturedAt:now,title:'Public title',imageUrls:['https://m.media-amazon.com/images/I/a.jpg','https://m.media-amazon.com/images/I/b.jpg'],email:'private@example.com'};
sql.prepare("INSERT INTO listing_cache(asin,marketplace,postal_code,payload,expires_at) VALUES(?,'US','10001',?,?)").run(asin,JSON.stringify(source),now+60000);
const issuer='https://team.cloudflareaccess.com', audience='gallery-test';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey);publicKey.kid='test';publicKey.use='sig';
const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const unsigned=b({alg:'RS256',kid:'test'})+'.'+b({iss:issuer,aud:[audience],exp:Math.floor(now/1000)+600});
const token=unsigned+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(unsigned))).toString('base64url');
const env={PREVIEW_DISABLED:'true',PREVIEW_GALLERY_TEST:'true',ACCESS_ISSUER:issuer,ACCESS_AUDIENCE:audience,AUDIT_DB:db,GEMINI_KEY:'secret',GEMINI_MONTHLY_CAP:'2'};
const req=(host=SAVED_GALLERY_HOST,auth=true,path=`/team/test-saved-gallery?asin=${asin}`)=>new Request(`https://${host}${path}`,{headers:auth?{'Cf-Access-Jwt-Assertion':token}:{}});
let images=0, ai=0, blocked=false;const oldFetch=globalThis.fetch;
globalThis.fetch=async (url,options={})=>{
  url=String(url);
  if(url===issuer+'/cdn-cgi/access/certs')return Response.json({keys:[publicKey]});
  if(url.startsWith('https://m.media-amazon.com/images/I/')){images++;assert.equal(options.redirect,'manual');if(blocked)return new Response('denied',{status:403,headers:{'content-type':'text/html'}});return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg'}})}
  if(url==='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'){
    ai++;assert.doesNotMatch(options.body,/private@example\.com|Public title|secret/);
    const output={findings:[{imageIndexes:[1],visibleText:[],observation:'The image shows a product on a plain background.',suggestion:'Consider an additional close-up of the visible material.'}]};
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]});
  }
  throw Error('Unexpected network request: '+url);
};
try {
  assert.equal((await worker.fetch(req('audit.sckivar.com'),env)).status,404,'custom production domain cannot enable preview');
  assert.equal((await worker.fetch(req('sckivar-listing-audit.sckivar.workers.dev'),env)).status,404,'production worker domain cannot enable preview');
  assert.equal((await worker.fetch(req(),{...env,PREVIEW_GALLERY_TEST:'false'})).status,404,'explicit opt-in is required');
  assert.equal((await worker.fetch(req(),{...env,PREVIEW_DISABLED:'false'})).status,404,'a normally running worker cannot expose the diagnostic');
  assert.equal((await worker.fetch(req(SAVED_GALLERY_HOST,false),env)).status,401,'team authentication is required');
  assert.equal((await worker.fetch(req(SAVED_GALLERY_HOST,true,'/team/test-saved-gallery?asin=BAD'),env)).status,400);
  assert.equal((await worker.fetch(req(SAVED_GALLERY_HOST,true,'/team/test-saved-gallery?asin=B000000001'),env)).status,503,'unknown listing never triggers lookup');
  assert.equal(ai,0);assert.equal(images,0);
  blocked=true;
  const denied=await (await worker.fetch(req(),env)).json();
  assert.equal(denied.status,'unavailable');assert.equal(denied.imageDiagnostics.length,2);assert.equal(denied.imageDiagnostics[0].outcome,'http_error');assert.equal(denied.imageDiagnostics[0].httpStatus,403);
  assert.equal(ai,0);assert.equal(sql.prepare("SELECT count(*) AS n FROM provider_usage WHERE provider='ai_gemini'").get().n,0,'unavailable images do not reserve Gemini');
  blocked=false;images=0;
  const first=await worker.fetch(req(),env); assert.equal(first.status,200);
  const result=await first.json();assert.equal(result.status,'completed');assert.equal(result.asin,asin);assert.equal(result.images.length,2);assert.equal(result.findings.length,1);assert.equal(result.imageDiagnostics.length,2);assert.equal(result.imageDiagnostics[0].outcome,'loaded');
  assert.equal(ai,1);assert.equal(images,2);
  const again=await (await worker.fetch(req(),env)).json();assert.deepEqual(again,result);assert.equal(ai,1);assert.equal(images,2,'reload reuses cached analysis');
  const secondAsin='B000000002';
  sql.prepare("INSERT INTO listing_cache(asin,marketplace,postal_code,payload,expires_at) VALUES(?,'US','10001',?,?)").run(secondAsin,JSON.stringify({...source,asin:secondAsin}),now+60000);
  const limited=await (await worker.fetch(req(SAVED_GALLERY_HOST,true,`/team/test-saved-gallery?asin=${secondAsin}`),env)).json();
  assert.equal(limited.status,'allowance_unavailable');assert.equal(ai,1,'a second saved listing cannot bypass the one-call preview cap');
  assert.equal(sql.prepare("SELECT used FROM provider_usage WHERE provider='ai_gemini'").get().used,1);
  assert.equal(sql.prepare("SELECT used FROM provider_usage WHERE provider='ai_gemini_gallery_preview'").get().used,1);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM provider_usage WHERE provider IN ('serpapi','rainforest','brightdata')").get().n,0);
  assert.equal(sql.prepare('SELECT payload FROM listing_cache WHERE asin=?').get(asin).payload,JSON.stringify(source),'original listing and customer data remain untouched');
  console.log('Private saved-gallery route is Access-protected, one-call bounded, cached, production-disabled and uses no listing providers or Apollo.');
} finally {globalThis.fetch=oldFetch}
