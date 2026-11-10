import assert from 'node:assert/strict';
import {ANALYSIS_REVISION} from './report-compat.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import sample from './sample.mjs';
import {AuditStore} from './store.mjs';
import {createLeadInvite} from './lead-access.mjs';
import {facts} from './test-distinct-facts.mjs';

const sql=new DatabaseSync(':memory:');sql.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(query).get(...args)??null},async run(){return sql.prepare(query).run(...args)},async all(){return {results:sql.prepare(query).all(...args)}}}}};
const now=Date.now(),asin='B0TEST1234',email='person@example.com',secret='s'.repeat(40),token=await createLeadInvite(email,secret,now+60000);
const oldCoverage={semantic:{assessed:9,applicable:9,unknown:0},questions:{assessed:5,applicable:10,unknown:5},semanticDistinctExcerpts:9,questionDistinctExcerpts:5};
// A valid previously cached v3 report predates the corrected assessment
// revision; it must be regenerated from the saved listing facts.
await new AuditStore(db).saveCache(asin,{asin,title:'Test product',bullets:facts,listingCapturedAt:now-30*24*60*60*1000+600000,textComplete:false,analysis:{score:65,textScore:81,sourceTextComplete:false,analysisRulesVersion:3,analysisRevision:7,scoreMethod:'preliminary-80-v1',scoreCoverage:oldCoverage,semantic:[{id:'timing'}],questions:[{question:'How long?'}]}},now-1);
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const output={semantic:ids.map((id,i)=>i<9?{id,status:'evident',evidence:facts[i]}:{id,status:'not_applicable'}),questions:Array.from({length:10},(_,i)=>({question:`Specific product question ${i}?`,priority:'must',...(i<5?{status:i<2?'evident':'partial',evidence:facts[i],issue:`Clarify product detail number ${i} for buyers.`}:{status:'insufficient'})}))};
output.semantic[2]={...output.semantic[2],status:'partial',issue:'Clarify how the bottle fits different cup holders.'};
let aiCalls=0;
const env={LIVE_AUDIT_ENABLED:'true',AUDIT_DB:db,AUDIT_IP_SECRET:'x'.repeat(40),INVITE_SECRET:secret,CF_AI_MONTHLY_CAP:'1',AI:{run:async()=>{aiCalls++;return {response:JSON.stringify(output)}}}};
const req=(id,version,emailValue=email,invite=token,ip='192.0.2.1')=>new Request(`https://audit.example.test/api/listing-readiness?asin=${id}`,{headers:{'CF-Connecting-IP':ip,'x-audit-email':emailValue,'x-audit-invite':invite,...(version?{'x-audit-report-version':version}:{})}});
let response=await worker.fetch(req(asin,'rules-v5','wrong@example.com'),env);assert.equal(response.status,403,'invitation check precedes version check');
response=await worker.fetch(req(asin,'rules-v5'),env);assert.equal(response.status,409);assert.match((await response.json()).error,/refresh/i);assert.equal(aiCalls,0,'old client cannot spend AI quota');
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM provider_usage').get().n,0,'old client cannot reserve any provider');
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM visitor_allowance').get().n,0,'old client is rejected before the visitor claim');
response=await worker.fetch(req(asin,'rules-v7'),env);assert.equal(response.status,200);
const data=(await response.json()).data;assert.equal(data.analysis.analysisRulesVersion,3);assert.equal(data.analysis.analysisRevision,ANALYSIS_REVISION);assert.equal(data.analysis.textScore,81);assert.equal(data.analysis.score,65);assert.equal(data.analysis.scoreMethod,'preliminary-80-v1');assert.equal(data.listingCapturedAt,now-30*24*60*60*1000+600000);assert.equal(aiCalls,1);assert.ok(sql.prepare('SELECT expires_at FROM listing_cache').get().expires_at<=data.listingCapturedAt+30*24*60*60*1000,'reanalysis must not extend the maximum source lifetime');
const usage=sql.prepare('SELECT provider FROM provider_usage').all();assert.equal(Array.from(usage,x=>x.provider).join(','),'ai_cloudflare','saved listing requires no listing-provider calls');
response=await worker.fetch(req(asin,'rules-v7'),env);assert.equal(response.status,200);assert.equal(aiCalls,1,'corrected result is reused without repeating AI or provider calls');
response=await worker.fetch(req(asin,'rules-v5'),env);assert.equal(response.status,409);assert.equal(aiCalls,1,'old clients cannot re-run AI on a completed report');
response=await worker.fetch(new Request('https://audit.example.test/listing-readiness-live.js'),{ASSETS:{fetch:async()=>new Response('script',{headers:{'cache-control':'public,max-age=86400'}})}});assert.equal(response.headers.get('cache-control'),'no-store','updated client code is not retained by browsers after a release');
response=await worker.fetch(req(sample.asin),{});assert.equal(response.status,200);assert.equal((await response.json()).source,'saved_snapshot','preview sample works without a new header');
const sampleEmail='sample@example.com',sampleToken=await createLeadInvite(sampleEmail,secret,now+60000);
response=await worker.fetch(req(sample.asin,null,sampleEmail,sampleToken,'192.0.2.2'),env);assert.equal(response.status,409,'historical fixture also requires a current client when live');
response=await worker.fetch(new Request('https://audit.example.test/team'),env);assert.equal(response.status,401,'team Access still requires authentication');
console.log('Exact worker preserves invite/team/sample behavior and blocks stale clients before using AI or listing quota.');
