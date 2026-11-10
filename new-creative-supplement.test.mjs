import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {AuditStore} from './store.mjs';
import {retrieveListing} from './retrieve.mjs';

const schema=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
const worker=await readFile(new URL('./worker.mjs',import.meta.url),'utf8');
const asin='B012345678', now=Date.UTC(2026,10,10);
const listing={asin,title:'Example hiking product',bullets:['A detailed feature for shoppers to consider.'],marketplace:'US',aPlus:null,brandStory:null};
function setup(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(schema);const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sqlite.prepare(query).get(...args)??null},async all(){return{results:sqlite.prepare(query).all(...args)}},async run(){return sqlite.prepare(query).run(...args)}}}};return {sqlite,store:new AuditStore(db)}}
const request=new Request('https://audit.example');
const params={request,asin,caps:{audit:10,serpapi:10,brightdata:10,rainforest:10},teamTest:true,enforceVisitorLimit:false,allowNewCreativeSupplement:true,rainforestSupplementCap:2,now};

test('new listing gets one matched creative supplement; cached repeats spend none',async()=>{
 const {store,sqlite}=setup();let primary=0,supplements=0;
 const adapters={serpapi:async()=>{primary++;return {...listing}},rainforest:async arg=>{supplements++;assert.equal(arg.requireAsinMatch,true);return {asin,aPlus:false,brandStory:false}}};
 const fresh=await retrieveListing({...params,store,adapters});
 assert.equal(fresh.data.aPlus,false);assert.equal(fresh.data.brandStory,false);assert.equal(fresh.data.creativeSupplement.asinVerified,asin);
 const repeated=await retrieveListing({...params,store,adapters});assert.equal(repeated.source,'cache');assert.equal(primary,1);assert.equal(supplements,1);
 assert.equal(sqlite.prepare("SELECT used FROM provider_usage WHERE provider='rainforest' AND period='lifetime'").get().used,1);
});

test('previously saved and expired-report sources never trigger a supplement',async()=>{
 const {store}=setup();await store.saveCache(asin,{...listing,listingCapturedAt:now-1000},now-1);let calls=0;
 const result=await retrieveListing({...params,store,adapters:{rainforest:async()=>{calls++;return {asin,aPlus:false}}}});
 assert.equal(result.source,'saved_listing');assert.equal(calls,0);assert.equal(result.data.aPlus,null);
});

test('finite supplement allowance and the shared test budget are both enforced',async()=>{
 for (const options of [{rainforestSupplementCap:0},{testSourceBudget:{key:'creative-check',cap:1}}]) {
  const {store}=setup();let calls=0;
  const result=await retrieveListing({...params,...options,store,adapters:{serpapi:async()=>({...listing}),rainforest:async()=>{calls++;return {asin,aPlus:false}}}});
  assert.equal(calls,0);assert.equal(result.data.aPlus,null);assert.equal(result.data.creativeSupplement.status,'not_reserved');
 }
});

test('known A+ data does not trigger a supplement and mismatched results are ignored',async()=>{
 let {store}=setup(),calls=0;
 let result=await retrieveListing({...params,store,adapters:{serpapi:async()=>({...listing,aPlus:true}),rainforest:async()=>{calls++;return {asin,aPlus:false}}}});
 assert.equal(calls,0);assert.equal(result.data.aPlus,true);
 ({store}=setup());result=await retrieveListing({...params,store,adapters:{serpapi:async()=>({...listing}),rainforest:async()=>{calls++;return {asin:'B000000000',aPlus:false}}}});
 assert.equal(calls,1);assert.equal(result.data.aPlus,null);assert.equal(result.data.creativeSupplement.status,'unavailable');
});

test('public worker supplies the configured finite lifetime cap for new supplements',()=>{
 assert.match(worker,/rainforestSupplementCap=Number\(env\.RAINFOREST_LIFETIME_CAP\)/);
 assert.match(worker,/allowNewCreativeSupplement:false,rainforestSupplementCap/);
});
