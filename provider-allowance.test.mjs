import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {AuditStore} from './store.mjs';
import {providerAllowance} from './provider-allowance.mjs';
import {retrieveListing} from './retrieve.mjs';
import {Unavailable} from './fallback.mjs';

const flags={serpapi:'SERPAPI_NATIVE_ALLOWANCE',brightdata:'BRIGHTDATA_NATIVE_ALLOWANCE',rainforest:'RAINFOREST_NATIVE_ALLOWANCE',gemini:'GEMINI_NATIVE_ALLOWANCE',openrouter:'OPENROUTER_NATIVE_ALLOWANCE',cloudflare:'CF_AI_NATIVE_ALLOWANCE'};
for (const [provider,flag] of Object.entries(flags)) {
  assert.equal(providerAllowance({},provider,2),2);
  for (const value of [undefined,'','TRUE','on',true]) assert.equal(providerAllowance({[flag]:value},provider,0),0);
  assert.equal(providerAllowance({[flag]:'true'},provider,0),Number.MAX_SAFE_INTEGER);
}
assert.equal(providerAllowance({UNKNOWN_NATIVE_ALLOWANCE:'true'},'unknown',0),0);
assert.equal(providerAllowance({},'serpapi',-1),0);
assert.equal(providerAllowance({},'serpapi','nan'),0);

const sql=new DatabaseSync(':memory:');sql.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const db={prepare(query){let values=[];return{bind(...args){values=args;return this},async first(){return sql.prepare(query).get(...values)??null},async run(){return sql.prepare(query).run(...values)},async all(){return {results:sql.prepare(query).all(...values)}}}}};
const store=new AuditStore(db), now=Date.UTC(2026,10,6), calls=[];
const data=asin=>({asin,title:'Example product',bullets:['Useful details for shoppers about this product.']});
const adapters={serpapi:async()=>{calls.push('serpapi');throw new Unavailable('HTTP_429')},brightdata:async({asin})=>{calls.push('brightdata');return data(asin)}};
const caps={audit:10,serpapi:providerAllowance({SERPAPI_NATIVE_ALLOWANCE:'true'},'serpapi',0),brightdata:providerAllowance({BRIGHTDATA_NATIVE_ALLOWANCE:'true'},'brightdata',0)};
const common={request:new Request('https://example.test'),store,adapters,caps,ipSecret:'x'.repeat(32),teamTest:true,enforceVisitorLimit:false,now};
// Native quota does not replace the explicit user-directed shared testing cap.
await assert.rejects(()=>retrieveListing({...common,asin:'B000000001',testSourceBudget:{key:'native-test',cap:1}}),Unavailable);
assert.deepEqual(calls,['serpapi']);
const result=await retrieveListing({...common,asin:'B000000002',testSourceBudget:{key:'native-test-two',cap:2}});
assert.equal(result.source,'brightdata');assert.deepEqual(calls,['serpapi','serpapi','brightdata']);
assert.equal(sql.prepare("SELECT used FROM provider_usage WHERE provider='test_source_attempts' AND period='native-test-two'").get().used,2);
await assert.rejects(()=>retrieveListing({...common,asin:'B000000003',caps:{...caps,audit:0},testSourceBudget:null}),Unavailable);
assert.equal(calls.length,3,'monthly audit limit remains independent');
console.log('Native provider allowance is per-provider opt-in, still counts calls, fails closed, retains shared test/audit controls, and falls back on a provider 429.');
