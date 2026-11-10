import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {AuditStore} from './store.mjs';
import {retrieveListing} from './retrieve.mjs';
import {sourceTestBudget} from './source-test-budget.mjs';
import {Unavailable} from './fallback.mjs';

const sql = new DatabaseSync(':memory:');
sql.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const db={prepare(query){let values=[];return {bind(...args){values=args;return this},async first(){return sql.prepare(query).get(...values)??null},async run(){return sql.prepare(query).run(...values)},async all(){return {results:sql.prepare(query).all(...values)}}}}};
const store=new AuditStore(db);
const add=(provider,period,used)=>sql.prepare('INSERT INTO provider_usage(provider,period,used) VALUES(?,?,?)').run(provider,period,used);
const used=(provider,period)=>sql.prepare('SELECT used FROM provider_usage WHERE provider=? AND period=?').get(provider,period)?.used??0;
const reset=()=>sql.exec('DELETE FROM provider_usage; DELETE FROM audit_reservations; DELETE FROM listing_cache; DELETE FROM listing_jobs;');
const baseline=()=>{add('test_source_attempts','nov-6-test-budget',8);add('serpapi','2026-11',9);add('rainforest','lifetime',4);add('brightdata','2026-11',1)};
const policy=sourceTestBudget({TEST_SOURCE_BUDGET_MODE:'approved-final'});
const asin='B00G49QZXM', now=Date.UTC(2026,10,10);
const caps={audit:100,serpapi:999,rainforest:999,brightdata:999};
let calls=[];
const adapters={
  serpapi:async({asin})=>{calls.push('serpapi');return {asin,title:'Hammock',bullets:['A hammock suitable for outdoor relaxation.'],aPlus:null}},
  rainforest:async({asin,requireAsinMatch})=>{calls.push('rainforest');assert.equal(requireAsinMatch,true);return {asin,title:'Hammock',bullets:['A hammock suitable for outdoor relaxation.'],aPlus:true,brandStory:false}},
  brightdata:async()=>{calls.push('brightdata');throw new Error('Bright Data must not be called')}
};
const run=(options={})=>retrieveListing({request:new Request('https://example.test'),asin,store,adapters,caps,ipSecret:'x'.repeat(32),teamTest:true,enforceVisitorLimit:false,now,testSourceBudget:policy,allowNewCreativeSupplement:true,rainforestSupplementCap:5,...options});

baseline();
await assert.rejects(()=>run({asin:'B000000001'}),Unavailable,'another ASIN cannot use the approved budget');
await assert.rejects(()=>run({teamTest:false}),Unavailable,'a non-team request cannot use the approved budget');
await assert.rejects(()=>run({now:Date.UTC(2026,11,1)}),Unavailable,'the special test cannot run after its accounting month');
assert.deepEqual(calls,[]);
assert.equal(used('test_source_attempts','nov-6-test-budget'),8);

const result=await run();
assert.equal(result.source,'serpapi');
assert.equal(result.data.aPlus,true);
assert.deepEqual(calls,['serpapi','rainforest']);
assert.equal(used('serpapi','2026-11'),10);
assert.equal(used('rainforest','lifetime'),5);
assert.equal(used('test_source_attempts','nov-6-test-budget'),10);
await run();
assert.deepEqual(calls,['serpapi','rainforest'],'same-ASIN cache reuse makes no further source requests');
assert.equal(await store.reserveTestSource('serpapi','2026-11',10,policy.key,10,{provider:9,test:8}),false);
assert.equal(await store.reserveTestSource('rainforest','lifetime',5,policy.key,10,{provider:4,test:8}),false);

reset();calls=[];baseline();
const failedFirst={...adapters,serpapi:async()=>{calls.push('serpapi');throw new Unavailable('Unavailable')},rainforest:async({asin})=>{calls.push('rainforest');return {asin,title:'Hammock',bullets:['A hammock suitable for outdoor relaxation.']}}};
const fallback=await run({adapters:failedFirst});
assert.equal(fallback.source,'rainforest');assert.deepEqual(calls,['serpapi','rainforest'],'Bright Data is skipped even during fallback');
assert.equal(used('test_source_attempts','nov-6-test-budget'),10);

reset();calls=[];baseline();
const bothFail={...adapters,serpapi:async()=>{calls.push('serpapi');throw new Unavailable('Unavailable')},rainforest:async()=>{calls.push('rainforest');throw new Unavailable('Unavailable')}};
await assert.rejects(()=>run({adapters:bothFail}),Unavailable);
await assert.rejects(()=>run({adapters:bothFail}),Unavailable,'a retry after both failures preserves the dispatch lock');
assert.deepEqual(calls,['serpapi','rainforest'],'failed source calls cannot be dispatched a second time');
assert.equal(used('test_source_attempts','nov-6-test-budget'),10);

reset();calls=[];add('test_source_attempts','nov-6-test-budget',8);add('serpapi','2026-11',8);add('rainforest','lifetime',4);
await assert.rejects(()=>run({adapters:{serpapi:adapters.serpapi}}),Unavailable,'a reset or missing provider counter cannot reopen the authorized quota');
assert.deepEqual(calls,[]);assert.equal(used('test_source_attempts','nov-6-test-budget'),8);

reset();calls=[];add('test_source_attempts','nov-6-test-budget',7);add('serpapi','2026-11',9);add('rainforest','lifetime',4);
await assert.rejects(()=>run({adapters:{serpapi:adapters.serpapi}}),Unavailable,'a reset shared counter fails closed');
assert.deepEqual(calls,[]);assert.equal(used('test_source_attempts','nov-6-test-budget'),7);

// Simultaneous requests race against the same durable SQLite statement. Even
// when one request times out after reservation, it cannot get a second slot.
reset();baseline();
const serpRaces=await Promise.all([0,1].map(()=>store.reserveTestSource('serpapi','2026-11',10,policy.key,10,{provider:9,test:8})));
assert.equal(serpRaces.filter(Boolean).length,1,'exactly one concurrent SerpApi reservation is allowed');
assert.equal(await store.reserveTestSource('serpapi','2026-11',10,policy.key,10,{provider:9,test:8}),false,'a failed or timed-out source still consumes its slot');
const rainforestRaces=await Promise.all([0,1].map(()=>store.reserveTestSource('rainforest','lifetime',5,policy.key,10,{provider:4,test:8})));
assert.equal(rainforestRaces.filter(Boolean).length,1,'exactly one concurrent Rainforest reservation is allowed');
assert.equal(await store.reserveTestSource('rainforest','lifetime',5,policy.key,10,{provider:4,test:8}),false,'a failed Rainforest call cannot be retried');
assert.equal(used('test_source_attempts','nov-6-test-budget'),10);

console.log('The approved source test stays on one ASIN, one request per source and ten total reservations.');
