import assert from 'node:assert/strict';
import {gemini,cloudflareBinding} from './analysis-providers.mjs';
import {firstAvailable} from './fallback.mjs';

let aborted=false;
// AbortSignal.timeout does not keep Node's event loop alive by itself.
const keepAlive=setTimeout(()=>{},1000);
const slow=gemini('unused',(_url,{signal})=>new Promise((_resolve,reject)=>{
 signal.addEventListener('abort',()=>{aborted=true;reject(new Error('timeout'));},{once:true});
}),10);
const reserved=[];
const result=await firstAvailable(['gemini','backup'],{gemini:slow,backup:async()=>({ok:true})},{title:'Example'},async name=>{reserved.push(name);return true});
assert.equal(aborted,true);
assert.equal(result.provider,'backup');
assert.deepEqual(reserved,['gemini','backup']);
let runs=0;
const binding=cloudflareBinding({run:()=>{runs++;return new Promise(()=>{});}},10);
const bindingReserved=[];
const bindingResult=await firstAvailable(['cloudflare','backup'],{cloudflare:binding,backup:async()=>({ok:true})},{title:'Example'},async name=>{bindingReserved.push(name);return true});
assert.equal(bindingResult.provider,'backup');
assert.equal(runs,1);
assert.deepEqual(bindingReserved,['cloudflare','backup']);
clearTimeout(keepAlive);
console.log('A stalled AI request stops and falls back with both usage reservations recorded.');
