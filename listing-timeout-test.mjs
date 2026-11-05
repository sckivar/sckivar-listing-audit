import assert from 'node:assert/strict';
import {serpApi,rainforest} from './listing-providers.mjs';
import {firstAvailable,Unavailable} from './fallback.mjs';

// The test uses no network and reserves every attempted provider.
const keepAlive=setTimeout(()=>{},1000);
let aborted=0;
const stalled=(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>{aborted++;reject(new Error('timeout'));},{once:true}));
const reserved=[];
const result=await firstAvailable(['serpapi','rainforest'],{
 serpapi:serpApi('unused',stalled,10),
 rainforest:async()=>({title:'Fallback listing'})
},{asin:'B000000001'},async name=>{reserved.push(name);return true});
assert.equal(result.provider,'rainforest');
assert.equal(aborted,1);
assert.deepEqual(reserved,['serpapi','rainforest']);
await assert.rejects(rainforest('unused',stalled,10)({asin:'B000000001'}),Unavailable);
assert.equal(aborted,2);
clearTimeout(keepAlive);
console.log('Stalled listing providers time out; attempts remain accounted for.');
