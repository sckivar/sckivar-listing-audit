// Local-only tests. All provider calls are replaced with in-memory responses.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {Pending} from './fallback.mjs';
import {brightData,brightDataResult} from './listing-providers.mjs';
import {gemini} from './analysis-providers.mjs';

const db=new DatabaseSync(':memory:');
db.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const d1={prepare(q){let values=[];return {bind(...args){values=args;return this},async first(){return db.prepare(q).get(...values)||null},async run(){return db.prepare(q).run(...values)}}}};
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const output={semantic:ids.map((id,i)=>({id,status:i===0?'opportunity':i===1?'partial':'evident',evidence:'comfortable daily breathing',issue:'Clarify who benefits, so buyers know if it fits their needs.'})),questions:Array.from({length:10},(_,i)=>({question:`Question number ${i}?`,priority:i<5?'must':'should',status:i===0?'opportunity':i===1?'partial':'evident',evidence:'comfortable daily breathing',issue:'Explain the detail so buyers can choose confidently.'}))};
let calls=0;
globalThis.fetch=async url=>{
 calls++;
 if(String(url).startsWith('https://serpapi.com/'))return Response.json({product_results:{title:'Product for comfortable daily breathing',asin:'B000000001'},about_item:['Made for comfortable daily breathing']});
 if(String(url).startsWith('https://generativelanguage.googleapis.com/'))return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]});
 throw Error('Unexpected request: external network is disabled in tests');
};
const env={LIVE_AUDIT_ENABLED:'true',AUDIT_DB:d1,AUDIT_IP_SECRET:'x'.repeat(32),AUDIT_MONTHLY_CAP:'100',SERPAPI_KEY:'fake',SERPAPI_MONTHLY_CAP:'2',GEMINI_KEY:'fake',GEMINI_MONTHLY_CAP:'2'};
const request=asin=>new Request(`https://example.test/api/listing-readiness?asin=${asin}`,{headers:{'CF-Connecting-IP':'203.0.113.42'}});
let response=await worker.fetch(request('B000000001'),env);assert.equal(response.status,200);let data=await response.json();assert.equal(data.data.analysis.semantic.length,2);assert.equal(data.data.analysis.questions.length,2);assert.ok(data.data.analysis.score<100);
response=await worker.fetch(request('B000000001'),env);assert.equal(response.status,200);assert.equal(calls,2,'Repeat must use cached report');
response=await worker.fetch(request('B000000002'),env);assert.equal(response.status,429);assert.equal(calls,2,'Second ASIN must not call providers');
let pending;try{await brightData('fake',async()=>Response.json({snapshot_id:'s_test'},{status:202}))({asin:'B000000001'})}catch(e){pending=e}assert.ok(pending instanceof Pending);assert.equal(pending.snapshotId,'s_test');
const brightMapped=await brightData('fake',async()=>Response.json([{asin:'B000000001',title:'Listing',images_count:4,video_count:0,plus_content:true}]))({asin:'B000000001'});assert.equal(brightMapped.imageCount,4);assert.equal(brightMapped.videoCount,0);assert.equal(brightMapped.aPlus,null,'Ambiguous plus_content must not be asserted as A+');
pending=null;try{await brightData('fake',async()=>Response.json({snapshot_id:'s_test'}))({asin:'B000000001'})}catch(e){pending=e}assert.ok(pending instanceof Pending);assert.equal(pending.snapshotId,'s_test');
let methods=[];const resumed=brightDataResult('fake',async(url,options)=>{methods.push(options.method||'GET');return String(url).includes('/progress/')?Response.json({status:'ready'}):Response.json([{asin:'B000000001',title:'Saved listing'}])});assert.equal((await resumed({asin:'B000000001',snapshotId:'s_test'})).title,'Saved listing');assert.deepEqual(methods,['GET','GET']);
const original=output.semantic[0].evidence;output.semantic[0].evidence='a fabricated excerpt that is not in the product';await assert.rejects(()=>gemini('fake',fetch)({title:'Product for comfortable daily breathing'}));output.semantic[0].evidence=original;
// Return up to five *verified* opportunities while keeping the actual total
// for the detailed-review prompt. Unknown checks must not pad the report.
const many=structuredClone(output);
many.semantic.forEach((x,i)=>{x.status=i<6?'opportunity':'insufficient'});
many.questions.forEach((x,i)=>{x.status=i<7?'partial':'insufficient'});
const manyResult=await gemini('fake',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(many)}]}}]}))({title:'Product for comfortable daily breathing'});
assert.equal(manyResult.semantic.length,5);assert.equal(manyResult.semanticTotal,6);
assert.equal(manyResult.questions.length,5);assert.equal(manyResult.questionsTotal,7);
assert.ok(manyResult.questions.slice(0,5).every(x=>x.priority==='must'));
const assets={fetch:async()=>new Response('<html>preview</html>',{headers:{'content-type':'text/html'}})};
const page=await worker.fetch(new Request('https://example.test/'),{ASSETS:assets});assert.equal(page.status,200);assert.match(page.headers.get('x-robots-tag'),/noindex/);
assert.equal((await worker.fetch(new Request('https://example.test/private'),{ASSETS:assets})).status,404);
console.log('Audit flow, partial scoring, quota protection, cache and delayed job checks passed.');
