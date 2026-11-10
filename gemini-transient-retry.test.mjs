import assert from 'node:assert/strict';
import {AI_ORDER, LISTING_ORDER, Unavailable, firstAvailable} from './fallback.mjs';

const complete={score:60,semantic:[{id:'a'},{id:'b'},{id:'c'}],questions:[{question:'a'},{question:'b'},{question:'c'}]};
let calls=[], reservations=[];
const reserve=async name=>{reservations.push(name);return true};
let outcome=await firstAvailable(AI_ORDER,{
  gemini:async()=>{calls.push('gemini');if(calls.length===1)throw new Unavailable('HTTP_503');return complete},
  openrouter:async()=>{calls.push('openrouter');return complete}
},{},reserve,{hedgeMs:1000});
assert.equal(outcome.provider,'gemini');
assert.deepEqual(calls,['gemini','gemini']);
assert.deepEqual(reservations,['gemini','gemini'],'each attempted request has its own allowance reservation');

calls=[]; reservations=[];
outcome=await firstAvailable(AI_ORDER,{
  gemini:async()=>{calls.push('gemini');throw new Unavailable('HTTP_503')},
  openrouter:async()=>{calls.push('openrouter');return complete}
},{},reserve,{hedgeMs:1000});
assert.equal(outcome.provider,'openrouter');
assert.deepEqual(calls,['gemini','gemini','openrouter'],'a second 503 moves on to the backup');

calls=[]; reservations=[];
outcome=await firstAvailable(AI_ORDER,{
  gemini:async()=>{calls.push('gemini');throw new Unavailable('HTTP_429')},
  openrouter:async()=>{calls.push('openrouter');return complete}
},{},reserve,{hedgeMs:1000});
assert.equal(outcome.provider,'openrouter');
assert.deepEqual(calls,['gemini','openrouter'],'quota errors must not be retried');

calls=[]; reservations=[];
outcome=await firstAvailable(AI_ORDER,{
  gemini:async()=>{calls.push('gemini');throw new Unavailable('HTTP_503')},
  openrouter:async()=>{calls.push('openrouter');return complete}
},{},async name=>{reservations.push(name);return name!=='gemini'||reservations.filter(x=>x==='gemini').length===1},{hedgeMs:1000});
assert.equal(outcome.provider,'openrouter');
assert.deepEqual(calls,['gemini','openrouter'],'a denied retry reservation must not call Gemini again');

calls=[];
outcome=await firstAvailable(LISTING_ORDER,{
  serpapi:async()=>{calls.push('serpapi');throw new Unavailable('HTTP_503')},
  brightdata:async()=>{calls.push('brightdata');return {title:'Example'}}
},{},async()=>true,{hedgeMs:1000});
assert.equal(outcome.provider,'brightdata');
assert.deepEqual(calls,['serpapi','brightdata'],'listing providers are not retried');

let rejectGemini; let geminiCalls=0;
const lateFailure=new Promise((_,reject)=>{rejectGemini=reject});
outcome=await firstAvailable(AI_ORDER,{
  gemini:async()=>{geminiCalls++;return lateFailure},
  openrouter:async()=>complete
},{},async()=>true,{hedgeMs:5});
assert.equal(outcome.provider,'openrouter','a slow primary must not delay a completed backup');
rejectGemini(new Unavailable('HTTP_503'));
await new Promise(resolve=>setTimeout(resolve,10));
assert.equal(geminiCalls,1,'a late 503 must not start a retry after a backup has finished');

console.log('Gemini transient retry is bounded, accounted, and preserves fast fallback.');
