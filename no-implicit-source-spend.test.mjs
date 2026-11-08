import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {AuditStore} from './store.mjs';
import {retrieveListing} from './retrieve.mjs';
import {Unavailable} from './fallback.mjs';

const schema=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
function setup(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(schema);const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sqlite.prepare(q).get(...args)??null},async all(){return {results:sqlite.prepare(q).all(...args)}},async run(){return sqlite.prepare(q).run(...args)}}}};return {sqlite,store:new AuditStore(db)};}
const now=Date.UTC(2026,10,8), caps={audit:10,serpapi:10,brightdata:10,rainforest:10};
const params={request:new Request('https://audit.example'),caps,ipSecret:'x'.repeat(40),teamTest:true,enforceVisitorLimit:false,now};
const asin='B012345678', listing={asin,title:'Comfortable hiking backpack',bullets:['Lightweight breathable straps support hiking adventures.'],aPlus:null,brandStory:null,listingCapturedAt:now-1000};

// A successful new SerpApi result is enough for text: do not also consume a
// limited Rainforest credit merely to improve the creative section.
let {store,sqlite}=setup(),serp=0,rain=0;
const sources={serpapi:async()=>{serp++;return {...listing}},rainforest:async()=>{rain++;throw Error('unexpected Rainforest request')}};
let result=await retrieveListing({...params,asin,store,adapters:sources});
assert.equal(result.source,'serpapi');assert.equal(serp,1);assert.equal(rain,0);
result=await retrieveListing({...params,asin,store,adapters:sources});
assert.equal(result.source,'cache');assert.equal(serp,1);assert.equal(rain,0);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM provider_usage WHERE provider='rainforest'").get().n,0);

// An expired report can reuse its still-valid source snapshot without any
// listing calls while a fresh AI assessment is prepared.
({store}=setup());await store.saveCache(asin,listing,now-1);serp=0;rain=0;
result=await retrieveListing({...params,asin,store,adapters:sources});
assert.equal(result.source,'saved_listing');assert.equal(serp,0);assert.equal(rain,0);

// Sparse cached data is not an excuse to dispatch a new paid source behind
// the scenes; fail without using a credit or consuming a visitor allowance.
({store}=setup());await store.saveCache(asin,{asin,title:'Short title',bullets:[],listingCapturedAt:now-1},now+1000);serp=0;rain=0;
await assert.rejects(()=>retrieveListing({...params,asin,store,adapters:sources}),Unavailable);
assert.equal(serp,0);assert.equal(rain,0);

// New incomplete source output still falls back in the existing order.
({store}=setup());serp=0;rain=0;let bright=0;
result=await retrieveListing({...params,asin,store,adapters:{serpapi:async()=>{serp++;return {asin,title:'Sparse',bullets:[]}},brightdata:async()=>{bright++;return listing},rainforest:async()=>{rain++;return listing}}});
assert.equal(result.source,'brightdata');assert.equal(serp,1);assert.equal(bright,1);assert.equal(rain,0);
console.log('Saved ASINs and sufficient primary results avoid implicit source spending; new sparse results retain fallback.');
