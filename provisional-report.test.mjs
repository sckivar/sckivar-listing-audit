import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {gemini} from './analysis-providers.mjs';
import {firstAvailable,AI_ORDER} from './fallback.mjs';
import {hasProvisionalReport,compatibleReport,ANALYSIS_REVISION} from './report-compat.mjs';
import {analyzeCachedPreview} from './cached-preview.mjs';
import {AuditStore} from './store.mjs';
import worker from './worker.mjs';
import {createLeadInvite} from './lead-access.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const asin='B000000001', now=Date.now();
const quote='Hypoallergenic and comfortable enough for all-night wear';
const listing={asin,marketplace:'US',title:'Example nasal strips',bullets:[quote],listingCapturedAt:now-1000,textComplete:false};
const answer=()=>({semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Specific buyer question ${i}?`,priority:'must',status:'insufficient'}))});
const run=output=>gemini('unused',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]}))(listing);
const output=answer();output.questions[0]={question:'How long can each strip be worn?',priority:'must',status:'partial',evidence:quote,issue:'Clarify the wear duration in hours so shoppers can plan.'};

test('validated, listing-specific unscored findings produce a provisional report',async()=>{
 const analysis=await run(output);assert.equal(analysis.score,null);assert.equal(analysis.questions.length,1);
 const data={...listing,analysis};assert.equal(hasProvisionalReport(data),true);
 const result=compatibleReport(data,'rules-v7');assert.equal(result.ok,true);assert.equal(result.data.analysis.provisional,true);assert.equal(result.data.analysis.score,null);
 assert.equal(analysis.analysisRevision,ANALYSIS_REVISION);
});

test('provisional reports reject absent, unanchored, contradictory and malformed findings',async()=>{
 const analysis=await run(output),data={...listing,analysis};
 const check=a=>assert.equal(hasProvisionalReport({...data,analysis:a}),false);
 check({...analysis,questions:[],semantic:[]});
 check({...analysis,questions:[{...analysis.questions[0],evidence:'This quote was never in the listing'}]});
 check({...analysis,questions:[{...analysis.questions[0],question:'A different buyer question?'}]});
 check({...analysis,assessmentStatuses:{...analysis.assessmentStatuses,questions:[]}});
 check({...analysis,assessmentStatuses:{...analysis.assessmentStatuses,questions:analysis.assessmentStatuses.questions.map((q,i)=>i===0?{...q,status:'evident'}:q)}});
 check({...analysis,score:61});
 check({...analysis,questions:[{...analysis.questions[0],issue:'<script>bad</script>'}]});
});

test('unscored fallback does not merge findings from different models',async()=>{
 const analysis=await run(output);
 const other={...analysis,questions:[],semantic:[{id:'function',evidence:quote,issue:'Clarify the intended use of this product.'}]};
 const selected=await firstAvailable(AI_ORDER,{gemini:async()=>analysis,cloudflare:async()=>other},listing,async()=>true,{hedgeMs:100});
 assert.equal(selected.provider,'gemini');assert.equal(selected.value.questions.length,1);assert.equal(selected.value.semantic.length,0);
 assert.equal(hasProvisionalReport({...listing,analysis:selected.value}),true);
});

test('saved provisional report is reused without another analysis or provider lookup',async()=>{
 const sql=new DatabaseSync(':memory:');for(const name of ['schema.sql','fixture-report-schema.sql'])sql.exec(await readFile(new URL('./'+name,import.meta.url),'utf8'));
 const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(query).get(...args)??null},async run(){return sql.prepare(query).run(...args)}}}};
 const store=new AuditStore(db);await store.saveCache(asin,listing,now+10000);let calls=0;
 const analyze=async()=>{calls++;return run(output)};
 const first=await analyzeCachedPreview({asin,db,store,analyze,now});const second=await analyzeCachedPreview({asin,db,store,analyze,now});
 assert.equal(first.analysis.provisional,true);assert.deepEqual(first,second);assert.equal(calls,1);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM provider_usage').get().n,0);
});

test('customer worker returns and reuses a validated provisional report without source calls',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
 const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(query).get(...args)??null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return sql.prepare(query).run(...args)}}}};
 await new AuditStore(db).saveCache(asin,listing,now+60000);
 const secret='s'.repeat(40),email='person@example.com',invite=await createLeadInvite(email,secret,now+60000);let aiCalls=0;
 const env={LIVE_AUDIT_ENABLED:'true',AUDIT_DB:db,AUDIT_IP_SECRET:'x'.repeat(40),INVITE_SECRET:secret,CF_AI_MONTHLY_CAP:'1',AI:{run:async()=>{aiCalls++;return {response:JSON.stringify(output)}}}};
 const req=()=>new Request(`https://audit.example.test/api/listing-readiness?asin=${asin}`,{headers:{'CF-Connecting-IP':'192.0.2.1','x-audit-email':email,'x-audit-invite':invite,'x-audit-report-version':'rules-v7'}});
 const original=globalThis.fetch;globalThis.fetch=async()=>{throw Error('No external network calls allowed')};
 try {
   const first=await worker.fetch(req(),env);assert.equal(first.status,200);const body=await first.json();assert.equal(body.data.analysis.provisional,true);assert.equal(body.data.analysis.score,null);
   const second=await worker.fetch(req(),env);assert.equal(second.status,200);assert.equal(aiCalls,1,'repeated request reuses the cached provisional result');
   assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM provider_usage WHERE provider IN ('serpapi','brightdata','rainforest')").get().n,0);
 } finally {globalThis.fetch=original}
});
