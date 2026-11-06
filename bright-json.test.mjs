import test from 'node:test';
import assert from 'node:assert/strict';
import {brightData} from './listing-providers.mjs';
import {Pending} from './fallback.mjs';
const asin='B08NCDSV82';
test('requests explicit JSON for a single US listing and 10001 ZIP',async()=>{
 let requests=0;const adapter=brightData('fake',async(url,opts)=>{requests++;const u=new URL(url),body=JSON.parse(opts.body);assert.equal(u.searchParams.get('format'),'json');assert.equal(u.searchParams.get('dataset_id'),'gd_l7q7dkf244hwjntr0');assert.equal(body.input.length,1);assert.equal(body.input[0].zipcode,'10001');return {status:200,ok:true,json:async()=>[{asin,title:'Test product',features:['Test description']}]}});
 const r=await adapter({asin});assert.equal(r.asin,asin);assert.equal(r.postalCode,null);assert.equal(requests,1);
});
test('HTTP 202 exposes pending snapshot without redispatch',async()=>{let requests=0;const adapter=brightData('fake',async()=>{requests++;return {status:202,json:async()=>({snapshot_id:'saved-snapshot'})}});await assert.rejects(()=>adapter({asin}),e=>e instanceof Pending&&e.snapshotId==='saved-snapshot');assert.equal(requests,1)});
