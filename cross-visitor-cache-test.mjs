import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {AuditStore} from './store.mjs';
import {createLeadInvite} from './lead-access.mjs';
import {ANALYSIS_REVISION} from './report-compat.mjs';
const sql=new DatabaseSync(':memory:');sql.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(query).get(...args)??null},async run(){return sql.prepare(query).run(...args)},async all(){return {results:sql.prepare(query).all(...args)}}}}};
const now=Date.now(),asin='B0TEST1234',another='B0TEST5678',secret='s'.repeat(40);
const coverage={semantic:{assessed:9,applicable:9,unknown:0},questions:{assessed:5,applicable:10,unknown:5},semanticDistinctExcerpts:9,questionDistinctExcerpts:5};
await new AuditStore(db).saveCache(asin,{asin,title:'Test product',bullets:['Product details for buyers'],listingSource:'serpapi',aPlus:true,listingCapturedAt:now-1000,analysis:{score:60,textScore:75,sourceTextComplete:false,analysisRulesVersion:3,analysisRevision:ANALYSIS_REVISION,scoreMethod:'preliminary-80-v1',scoreCoverage:coverage,semantic:[{id:'audience',status:'partial',evidence:'Product details for buyers',issue:'Clarify who this product is intended to help.'}],questions:[{question:'Who is this product for?',priority:'must',status:'partial',evidence:'Product details for buyers',issue:'Clarify which shoppers this product is designed for.'}]}},now+60000);
const env={LIVE_AUDIT_ENABLED:'true',AUDIT_DB:db,AUDIT_IP_SECRET:'x'.repeat(40),INVITE_SECRET:secret};
const request=async(email,ip,id=asin)=>new Request(`https://audit.example.test/api/listing-readiness?asin=${id}`,{headers:{'CF-Connecting-IP':ip,'x-audit-email':email,'x-audit-invite':await createLeadInvite(email,secret,now+60000),'x-audit-report-version':'rules-v6'}});
for(const [email,ip] of [['test@example.com','192.0.2.1'],['client@example.com','192.0.2.2'],['another@example.com','192.0.2.1']]){const result=await worker.fetch(await request(email,ip),env);assert.equal(result.status,200,`${email} should access the same cached ASIN`);const data=(await result.json()).data;assert.equal(data.asin,asin);assert.equal(data.aPlus,null,'an old ambiguous SerpApi positive must not appear as a verified finding');}
// The competing ASIN must itself be available; otherwise source availability
// alone can reject the request and the visitor limit is not exercised.
await new AuditStore(db).saveCache(another,{asin:another,title:'Another product',bullets:['Another substantive buyer-facing product feature.'],listingCapturedAt:now,creativeSupplement:{status:'completed'}},now+60000);
assert.equal((await worker.fetch(await request('client@example.com','192.0.2.2',another),env)).status,429,'a visitor cannot use their same identity for another ASIN');
assert.equal((await worker.fetch(await request('new@example.com','192.0.2.1',another),env)).status,429,'a shared IP already claimed for a different ASIN is blocked');
assert.equal(sql.prepare('SELECT COUNT(*) n FROM provider_usage').get().n,0,'same listing is served without provider or AI usage');
console.log('Multiple invited visitors, including a shared IP, can open the same cached ASIN; a different ASIN is limited by either identity.');
