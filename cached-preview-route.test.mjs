import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import sample from './sample.mjs';

const sql=new DatabaseSync(':memory:');
for(const name of ['schema.sql','fixture-report-schema.sql'])sql.exec(await readFile(new URL('./'+name,import.meta.url),'utf8'));
const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(query).get(...args)??null},async run(){return sql.prepare(query).run(...args)},async all(){return{results:sql.prepare(query).all(...args)}}}}};
const asin='B003B10DIY', original={asin,title:sample.title,bullets:sample.bullets,marketplace:'US',postalCode:null,listingSource:'serpapi',textComplete:true,aPlus:true,brandStory:false,creativeSupplement:{provider:'rainforest',status:'completed',aPlus:true,brandStory:false}};
sql.prepare("INSERT INTO listing_cache(asin,marketplace,postal_code,payload,expires_at) VALUES(?,'US','10001',?,?)").run(asin,JSON.stringify(original),Date.now()-1);
const issuer='https://team.cloudflareaccess.com',audience='audit-app';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const key=await crypto.subtle.exportKey('jwk',pair.publicKey);key.kid='test';key.use='sig';
const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const content=b({alg:'RS256',kid:'test'})+'.'+b({iss:issuer,aud:[audience],exp:Math.floor(Date.now()/1000)+60});
const token=content+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(content))).toString('base64url');
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const anchors=sample.bullets.flatMap(x=>[x.slice(0,45),x.slice(65,110)]);
const output={semantic:ids.map((id,i)=>i<9?{id,status:i===2?'partial':'evident',evidence:anchors[i],issue:'Clarify the time needed to apply the strip.'}:{id,status:'not_applicable'}),questions:Array.from({length:10},(_,i)=>({question:`Buyer question ${i}?`,priority:'must',...(i<5?{status:i===0?'partial':'evident',evidence:anchors[i],issue:'Clarify how long the adhesive lasts during activity.'}:{status:'insufficient'})}))};
let aiCalls=0,network=0;const env={PREVIEW_DISABLED:'true',PREVIEW_SAVED_TEST:'true',ACCESS_ISSUER:issuer,ACCESS_AUDIENCE:audience,AUDIT_DB:db,CF_AI_MONTHLY_CAP:'1',AI:{async run(){aiCalls++;return{response:JSON.stringify(output)}}}};
const request=(path,auth=true)=>new Request('https://preview.example'+path,{headers:auth?{'Cf-Access-Jwt-Assertion':token}:{}});
const originalFetch=globalThis.fetch;globalThis.fetch=async url=>{network++;assert.equal(String(url),issuer+'/cdn-cgi/access/certs','no listing or Apollo calls');return Response.json({keys:[key]})};
try{
 assert.equal((await worker.fetch(request('/team/test-saved-listing?asin='+asin,false),env)).status,401);
 assert.equal((await worker.fetch(request('/team/test-saved-listing?asin=bad'),env)).status,400);
 const first=await worker.fetch(request('/team/test-saved-listing?asin='+asin),env);assert.equal(first.status,200);const data=await first.json();assert.equal(data.data.asin,asin);assert.equal(data.data.historicalSnapshot,true);assert.equal(data.data.listingCapturedAt,null);assert.equal(data.data.provenance.capturedOn,null,'never invent the legacy capture date');assert.equal(data.data.textComplete,false,'legacy data is not a complete live listing');assert.equal(data.data.aPlus,null,'unverified legacy creative data is unknown');assert.equal(data.data.brandStory,null,'unverified legacy creative data is unknown');
 const again=await worker.fetch(request('/team/test-saved-listing?asin='+asin),env);assert.equal(again.status,200);assert.equal(aiCalls,1);
 const status=await (await worker.fetch(request('/team/test-saved-status?asin='+asin),env)).json();assert.equal(status.status,'SUCCESS');
 assert.equal(sql.prepare('SELECT payload FROM listing_cache WHERE asin=?').get(asin).payload,JSON.stringify(original));
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM provider_usage WHERE provider IN ('serpapi','brightdata','rainforest')").get().n,0);
 assert.ok(network>=3);
}finally{globalThis.fetch=originalFetch}
