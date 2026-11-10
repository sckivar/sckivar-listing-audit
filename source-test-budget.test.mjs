import assert from 'node:assert/strict';
import {sourceTestBudget} from './source-test-budget.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {AuditStore} from './store.mjs';
import {retrieveListing} from './retrieve.mjs';
import {Unavailable} from './fallback.mjs';

for (const setting of [undefined, '', 'bounded']) {
  assert.deepEqual(sourceTestBudget({TEST_SOURCE_BUDGET_MODE: setting}),
    {key: 'nov-6-test-budget', cap: 9}, 'invalid or unset mode must keep the existing shared cap');
}
for (const setting of ['OFF', 'disabled', 'off ', false, 'approved-final ']) {
  assert.deepEqual(sourceTestBudget({TEST_SOURCE_BUDGET_MODE: setting}),
    {key: 'nov-6-test-budget', cap: 0}, 'unknown explicit modes must fail closed');
}
assert.equal(sourceTestBudget({TEST_SOURCE_BUDGET_MODE: 'off'}), null,
  'only explicit release configuration removes the shared test ceiling');

const sql = new DatabaseSync(':memory:');
sql.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
const db = {prepare(query){let values=[];return {bind(...args){values=args;return this},async first(){return sql.prepare(query).get(...values)??null},async run(){return sql.prepare(query).run(...values)},async all(){return {results:sql.prepare(query).all(...values)}}}}};
const store = new AuditStore(db), now=Date.UTC(2026,10,6);
sql.prepare('INSERT INTO provider_usage VALUES (?,?,?)').run('test_source_attempts','nov-6-test-budget',9);
let calls=0;
const adapters={serpapi:async({asin})=>{calls++;return {asin,title:'Example listing',bullets:['This is a sufficiently detailed product description.']}}};
// Isolate provider budgets from the separately tested visitor-IP limiter.
const common={request:new Request('https://example.test'),store,adapters,ipSecret:'x'.repeat(32),teamTest:true,enforceVisitorLimit:false,now};
await assert.rejects(()=>retrieveListing({...common,asin:'B000000001',caps:{audit:5,serpapi:1},testSourceBudget:sourceTestBudget({})}),Unavailable);
assert.equal(calls,0,'exhausted shared budget must prevent provider calls');
const live=await retrieveListing({...common,asin:'B000000002',caps:{audit:5,serpapi:1},testSourceBudget:sourceTestBudget({TEST_SOURCE_BUDGET_MODE:'off'})});
assert.equal(live.source,'serpapi');assert.equal(calls,1);
await assert.rejects(()=>retrieveListing({...common,asin:'B000000003',caps:{audit:5,serpapi:1},testSourceBudget:null}),Unavailable);
assert.equal(calls,1,'provider cap still blocks calls after release switch');
await assert.rejects(()=>retrieveListing({...common,asin:'B000000004',caps:{audit:0,serpapi:10},testSourceBudget:null}),Unavailable);
assert.equal(calls,1,'audit cap still blocks calls after release switch');
console.log('Shared test ceiling and independent release limits passed.');
