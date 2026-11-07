import assert from 'node:assert/strict';
import { firstAvailable, AI_ORDER, LISTING_ORDER, Unavailable, Pending } from './fallback.mjs';const partial={score:70,semantic:[{}],questions:[{}]};const complete={score:64,semantic:Array(5).fill({}),questions:Array(5).fill({})};
let reserved=[];
const reserve=async name=>{reserved.push(name);return true};
const result=await firstAvailable(AI_ORDER,{gemini:async()=>partial,openrouter:async()=>complete,cloudflare:async()=>{throw Error('unnecessary request')}},{},reserve);
assert.equal(result.provider,'openrouter');
assert.deepEqual(reserved,['gemini','openrouter']);
reserved=[];
const retained=await firstAvailable(AI_ORDER,{gemini:async()=>partial,openrouter:async()=>{throw new Unavailable()}},{},reserve);
assert.equal(retained.provider,'gemini');
const listing=await firstAvailable(LISTING_ORDER,{serpapi:async()=>({title:'Listing'}),brightdata:async()=>{throw Error('unnecessary request')}},{},async()=>true);
assert.equal(listing.provider,'serpapi');
await assert.rejects(()=>firstAvailable(LISTING_ORDER,{serpapi:async()=>{throw new Pending('wait')},brightdata:async()=>({title:'Listing'})},{},async()=>true),Pending);
console.log('Quality-aware AI fallback and listing safety passed.');
// A fast first backup must not consume the second backup's allowance.
let called=[];const full={score:60,semantic:[{},{},{}],questions:[{},{},{}]};
const hedged=await firstAvailable(AI_ORDER,{gemini:async()=>{called.push('gemini');return new Promise(()=>{})},openrouter:async()=>{called.push('openrouter');return full},cloudflare:async()=>{called.push('cloudflare');return full}},{},async()=>true,{hedgeMs:5});
assert.equal(hedged.provider,'openrouter');assert.deepEqual(called,['gemini','openrouter']);
