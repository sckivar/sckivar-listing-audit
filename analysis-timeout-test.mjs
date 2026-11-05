import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';
import {firstAvailable} from './fallback.mjs';

let aborted=false;
const slow=gemini('unused',(_url,{signal})=>new Promise((_resolve,reject)=>{
 signal.addEventListener('abort',()=>{aborted=true;reject(new Error('timeout'));},{once:true});
}),10);
const reserved=[];
const result=await firstAvailable(['gemini','backup'],{gemini:slow,backup:async()=>({ok:true})},{title:'Example'},async name=>{reserved.push(name);return true});
assert.equal(aborted,true);
assert.equal(result.provider,'backup');
assert.deepEqual(reserved,['gemini','backup']);
console.log('A stalled AI request stops and falls back with both usage reservations recorded.');
