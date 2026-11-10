import assert from 'node:assert/strict';
import {ANALYSIS_REVISION} from './report-compat.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {AuditStore} from './store.mjs';
import {createLeadInvite} from './lead-access.mjs';
import {facts} from './test-distinct-facts.mjs';
import {retrieveListing} from './retrieve.mjs';
const sql=new DatabaseSync(':memory:');sql.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(query).get(...args)??null},async run(){return sql.prepare(query).run(...args)},async all(){return {results:sql.prepare(query).all(...args)}}}}};
const store=new AuditStore(db), now=Date.now(), asin='B0TEST1234', email='person@example.com',secret='s'.repeat(40),token=await createLeadInvite(email,secret,now+60000),expiry=now+600000;
await store.saveCache(asin,{asin,title:'Test product',bullets:facts,listingCapturedAt:now-1000,textComplete:false,aPlus:null},expiry);
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const output={semantic:ids.map((id,i)=>i<9?{id,status:'evident',evidence:facts[i]}:{id,status:'not_applicable'}),questions:Array.from({length:10},(_,i)=>({question:`Specific product question ${i}?`,priority:'must',...(i<5?{status:i<2?'evident':'partial',evidence:facts[i],issue:`Clarify product detail number ${i} for buyers.`}:{status:'insufficient'})}))};
output.semantic[2]={...output.semantic[2],status:'partial',issue:'Clarify how the bottle fits different cup holders.'};
let releaseAi, signalStart;const aiStarted=new Promise(r=>signalStart=r), aiBlocked=new Promise(r=>releaseAi=r), inputs=[];let aiCalls=0;
const env={LIVE_AUDIT_ENABLED:'true',AUDIT_DB:db,AUDIT_IP_SECRET:'x'.repeat(40),INVITE_SECRET:secret,CF_AI_MONTHLY_CAP:'2',AI:{run:async(_model,body)=>{inputs.push(JSON.parse(body.messages[1].content));aiCalls++;if(aiCalls===1){signalStart();await aiBlocked;}return {response:JSON.stringify(output)}}}};
const req=()=>new Request(`https://audit.example.test/api/listing-readiness?asin=${asin}`,{headers:{'CF-Connecting-IP':'192.0.2.1','x-audit-email':email,'x-audit-invite':token,'x-audit-report-version':'rules-v6'}});
let calls=0;const priorFetch=globalThis.fetch;globalThis.fetch=async url=>{calls++;assert.equal(new URL(url).hostname,'api.rainforestapi.com');return Response.json({request_info:{success:true},product:{asin,title:'Test product',feature_bullets:facts,a_plus_content:{has_a_plus_content:true,body:'<h2>How to apply this product</h2><p>Apply before heading outdoors.</p>'}}});};
try{
 const first=worker.fetch(req(),env);await aiStarted;
 const second=await worker.fetch(req(),{...env,RAINFOREST_KEY:'fake-key',RAINFOREST_LIFETIME_CAP:'1'});
 assert.equal(second.status,202,'second request sees analysis already in progress');assert.equal(calls,0,'normal requests do not fetch creative supplements');
 // An explicit internal supplement can still race an ongoing analysis.
 await retrieveListing({request:req(),asin,store,adapters:{rainforest:async()=>{calls++;return {asin,aPlus:true,supplementText:'How to apply: Apply before heading outdoors.'}}},caps:{audit:1,rainforest:1},teamTest:true,enforceVisitorLimit:false,allowCreativeSupplement:true,now});assert.equal(calls,1);
 const enriched=await store.cached(asin,now);assert.match(enriched.supplementText,/How to apply/);assert.equal(enriched.creativeSupplement.asinVerified,asin,'matched supplement retains ASIN provenance');assert.equal(enriched.analysis,undefined);assert.equal(sql.prepare('select expires_at from listing_cache').get().expires_at,expiry);
 releaseAi();const stale=await first;assert.equal(stale.status,202,'stale AI result is never returned or stored');
 const clean=await worker.fetch(req(),{...env,RAINFOREST_KEY:'fake-key',RAINFOREST_LIFETIME_CAP:'1'});assert.equal(clean.status,200);const data=(await clean.json()).data;assert.equal(data.analysis.analysisRevision,ANALYSIS_REVISION);assert.match(inputs[1].description,/How to apply/);assert.equal(calls,1,'cached supplement prevents repeat lookup');
 assert.equal(inputs[0].description.includes('How to apply'),false);assert.equal(aiCalls,2);
 console.log('Concurrent worker requests: stale report rejected; a retry uses enriched cache without new provider requests.');
}finally{globalThis.fetch=priorFetch;releaseAi();}
