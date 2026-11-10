// Local-only tests. All provider calls are replaced with in-memory responses.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {Pending} from './fallback.mjs';
import {brightData,brightDataResult} from './listing-providers.mjs';
import {gemini} from './analysis-providers.mjs';
import {createLeadInvite} from './lead-access.mjs';
import {facts} from './test-distinct-facts.mjs';

const db=new DatabaseSync(':memory:');
db.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const d1={prepare(q){let values=[];return {bind(...args){values=args;return this},async first(){return db.prepare(q).get(...values)||null},async all(){return {results:db.prepare(q).all(...values)}},async run(){const r=db.prepare(q).run(...values);return {...r,meta:{changes:Number(r.changes)}}}}}};
// The saved Pneuma snapshot is served even when its table is absent. Neither
// this path nor the database fixture may dispatch a listing provider call.
const realFetch=globalThis.fetch;let sampleCalls=0;
globalThis.fetch=async()=>{sampleCalls++;throw new Error('Unexpected provider request')};
const sampleReq=new Request('https://example.test/api/listing-readiness?asin=B0F2PGZ7ZN');
let sampleResponse=await worker.fetch(sampleReq,{AUDIT_DB:d1});
let savedSample=await sampleResponse.json();
assert.equal(sampleResponse.status,200);assert.equal(savedSample.data.postalCode,null);
assert.equal(savedSample.source_postal_code,null);assert.equal(savedSample.data.bullets.length,5);
db.exec(await readFile(new URL('./pneuma-fixture.sql',import.meta.url),'utf8'));
let pinned=JSON.parse(db.prepare('SELECT payload FROM listing_fixture WHERE asin = ?').get('B0F2PGZ7ZN').payload);
pinned.title+=' (fixture verification)';db.prepare('UPDATE listing_fixture SET payload = ? WHERE asin = ?').run(JSON.stringify(pinned),'B0F2PGZ7ZN');
savedSample=await (await worker.fetch(sampleReq,{AUDIT_DB:d1})).json();
assert.match(savedSample.data.title,/fixture verification/);assert.equal(savedSample.data.provenance.sourcePostalCode,null);
db.prepare('UPDATE listing_fixture SET payload = ? WHERE asin = ?').run('{broken','B0F2PGZ7ZN');
savedSample=await (await worker.fetch(sampleReq,{AUDIT_DB:d1})).json();
assert.doesNotMatch(savedSample.data.title,/fixture verification/);assert.equal(savedSample.data.bullets.length,5);
assert.equal(sampleCalls,0);globalThis.fetch=realFetch;
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const output={semantic:ids.map((id,i)=>i<9?{id,status:'evident',evidence:facts[i]}:{id,status:'not_applicable'}),questions:Array.from({length:10},(_,i)=>({question:'Specific product question '+i+'?',priority:'must',...(i<5?{status:i<2?'evident':'partial',evidence:facts[i],issue:'Clarify product detail number '+i+' for buyers.'}:{status:'insufficient'})}))};
output.semantic[2]={...output.semantic[2],status:'partial',issue:'Clarify how the bottle fits different cup holders.'};
let calls=0;
globalThis.fetch=async url=>{
 calls++;
 if(String(url).startsWith('https://serpapi.com/'))return Response.json({product_results:{title:'Insulated water bottle',asin:'B000000001'},about_item:facts});
 if(String(url).startsWith('https://generativelanguage.googleapis.com/'))return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]});
 throw Error('Unexpected request: external network is disabled in tests');
};
const env={LIVE_AUDIT_ENABLED:'true',AUDIT_DB:d1,AUDIT_IP_SECRET:'x'.repeat(32),AUDIT_MONTHLY_CAP:'100',SERPAPI_KEY:'fake',SERPAPI_MONTHLY_CAP:'2',GEMINI_KEY:'fake',GEMINI_MONTHLY_CAP:'2',INVITE_SECRET:'test-secret'};
const invite=await createLeadInvite('test@example.test','test-secret',Date.now()+60000);
const request=asin=>new Request(`https://example.test/api/listing-readiness?asin=${asin}`,{headers:{'CF-Connecting-IP':'203.0.113.42','x-audit-invite':invite,'x-audit-email':'test@example.test','x-audit-report-version':'rules-v7'}});
let response=await worker.fetch(request('B000000001'),env);assert.equal(response.status,200);let data=await response.json();assert.equal(data.data.analysis.semantic.length,1);assert.equal(data.data.analysis.questions.length,3);assert.ok(data.data.analysis.score<100);
response=await worker.fetch(request('B000000001'),env);assert.equal(response.status,200);assert.equal(calls,2,'Repeat must use cached report');
response=await worker.fetch(request('B000000002'),env);assert.equal(response.status,429);assert.equal(calls,2,'Second ASIN must not call providers');
let pending;try{await brightData('fake',async()=>Response.json({snapshot_id:'s_test'},{status:202}))({asin:'B000000001'})}catch(e){pending=e}assert.ok(pending instanceof Pending);assert.equal(pending.snapshotId,'s_test');
const brightMapped=await brightData('fake',async()=>Response.json([{asin:'B000000001',title:'Listing',images_count:4,video_count:0,plus_content:true}]))({asin:'B000000001'});assert.equal(brightMapped.imageCount,4);assert.equal(brightMapped.videoCount,0);assert.equal(brightMapped.aPlus,null,'Ambiguous plus_content must not be asserted as A+');
pending=null;try{await brightData('fake',async()=>Response.json({snapshot_id:'s_test'}))({asin:'B000000001'})}catch(e){pending=e}assert.ok(pending instanceof Pending);assert.equal(pending.snapshotId,'s_test');
let methods=[];const resumed=brightDataResult('fake',async(url,options)=>{methods.push(options.method||'GET');return String(url).includes('/progress/')?Response.json({status:'ready'}):Response.json([{asin:'B000000001',title:'Saved listing'}])});assert.equal((await resumed({asin:'B000000001',snapshotId:'s_test'})).title,'Saved listing');assert.deepEqual(methods,['GET','GET']);
const original=output.semantic[0].evidence;output.semantic[0].evidence='a fabricated excerpt that is not in the product';const isolated=await gemini('fake',fetch)({title:'Insulated water bottle',bullets:facts});assert.ok(!isolated.semantic.some(x=>x.id==='function'));output.semantic[0].evidence=original;
// Return up to three *verified* opportunities while keeping the actual total
// for the detailed-review prompt. Unknown checks must not pad the report.
const many=structuredClone(output);
many.semantic.forEach((x,i)=>{x.status=i<6?'partial':'insufficient';if(i<6)x.issue='Explain product detail number '+i+' for shoppers.'});
many.questions.forEach((x,i)=>{x.status=i<7?'partial':'insufficient';if(i<7){x.evidence=facts[i];x.issue='Clarify buyer question number '+i+' in the product details.'}});
const manyResult=await gemini('fake',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(many)}]}}]}))({title:'Insulated water bottle',bullets:facts});
assert.equal(manyResult.semantic.length,3);assert.equal(manyResult.semanticTotal,6);
assert.equal(manyResult.questions.length,3);assert.equal(manyResult.questionsTotal,7);
assert.ok(manyResult.questions.slice(0,3).every(x=>x.priority==='must'));
const broad=structuredClone(output);
broad.semantic[0].status='partial';broad.semantic[0].issue='The listing only highlights comfort without addressing exact dimensions.';
broad.questions[0].status='partial';broad.questions[0].issue='Dimensions are missing from the listing.';
const broadResult=await gemini('fake',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(broad)}]}}]}))({title:'Insulated water bottle',bullets:facts,textComplete:false});
assert.ok(!broadResult.semantic.some(x=>x.id==='function'));
assert.ok(!broadResult.questions.some(x=>x.question==='Specific product question 0?'));
const assets={fetch:async()=>new Response('<html>preview</html>',{headers:{'content-type':'text/html'}})};
const page=await worker.fetch(new Request('https://example.test/'),{ASSETS:assets});assert.equal(page.status,200);assert.match(page.headers.get('x-robots-tag'),/noindex/);
assert.equal((await worker.fetch(new Request('https://example.test/private'),{ASSETS:assets})).status,404);
console.log('Audit flow, partial scoring, quota protection, cache and delayed job checks passed.');
