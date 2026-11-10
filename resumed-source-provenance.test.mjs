import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {AuditStore} from './store.mjs';
import {retrieveListing} from './retrieve.mjs';
import {safeCreativeEvidence} from './creative-provenance.mjs';
import {Pending, FailedSnapshot} from './fallback.mjs';

const schema=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
const asin='B000000001',now=Date.now();
function makeStore(){const db=new DatabaseSync(':memory:');db.exec(schema);return new AuditStore({prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return db.prepare(q).get(...args)||null},async all(){return {results:db.prepare(q).all(...args)}},async run(){return db.prepare(q).run(...args)}}}})}
const caps={audit:10,brightdata:10,rainforest:10};
const request=new Request('https://example.test/');
const product={asin,title:'An example product title',bullets:['A distinctive feature with meaningful detail for shoppers.']};
async function execute(store,adapters){return retrieveListing({request,asin,store,adapters,caps,teamTest:true,enforceVisitorLimit:false,now})}

// Bright Data reports a pending snapshot, which is resumed without another
// source reservation. Its explicitly observed Premium A+ survives caching.
{
 const store=makeStore();let calls=0;
 const adapters={brightdata:async()=>{calls++;throw new Pending('queued','snapshot')},brightdataResume:async()=>({...product,aPlus:true,aPlusType:'premium'})};
 await assert.rejects(()=>execute(store,adapters),Pending);
 const first=await execute(store,adapters);
 assert.equal(first.data.listingSource,'brightdata');
 assert.equal(safeCreativeEvidence(first.data).aPlus,true);
 const cached=await execute(store,adapters);
 assert.equal(cached.data.listingSource,'brightdata');
 assert.equal(safeCreativeEvidence(cached.data).aPlus,true);
 assert.equal(calls,1);
}

// Failed snapshots may recover through a reserved Rainforest request. Its
// explicit creative observations retain the correct source across reloads.
{
 const store=makeStore();let rainforestCalls=0;
 const adapters={brightdata:async()=>{throw new Pending('queued','snapshot')},brightdataResume:async()=>{throw new FailedSnapshot('failed')},rainforest:async()=>{rainforestCalls++;return {...product,aPlus:false,brandStory:false}}};
 await assert.rejects(()=>execute(store,adapters),Pending);
 const first=await execute(store,adapters);
 assert.equal(first.data.listingSource,'rainforest');
 assert.equal(safeCreativeEvidence(first.data).aPlus,false);
 assert.equal(safeCreativeEvidence(first.data).brandStory,false);
 const cached=await execute(store,adapters);
 assert.equal(cached.data.listingSource,'rainforest');
 assert.equal(safeCreativeEvidence(cached.data).aPlus,false);
 assert.equal(rainforestCalls,1);
}
