import assert from 'node:assert/strict';
import {firstAvailable, AI_ORDER, Unavailable} from './fallback.mjs';
import {hasUsableReport, ANALYSIS_REVISION} from './report-compat.mjs';

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const report=(score,s,q,usable=true)=>({score,usable,semantic:Array.from({length:s},(_,i)=>({id:`s${score}-${i}`})),questions:Array.from({length:q},(_,i)=>({question:`q${score}-${i}`}))});
const partial=report(48,2,1), better=report(57,3,2), complete=report(61,3,3), noScore={score:null,semantic:[],questions:[]};
const gate=value=>value.usable===true;

// Exercise the same real report gate the worker supplies to firstAvailable.
const source={asin:'B012345678',title:'Example product',bullets:['A meaningful example of product functionality.']};
const realValid={score:56,textScore:70,sourceTextComplete:false,analysisRulesVersion:3,analysisRevision:ANALYSIS_REVISION,scoreMethod:'preliminary-80-v1',scoreCoverage:{semantic:{assessed:8,applicable:10,unknown:2},questions:{assessed:5,applicable:10,unknown:5},semanticDistinctExcerpts:5,questionDistinctExcerpts:5},semantic:[{id:'timing',issue:'Clarify how long the product takes.'}],questions:[{question:'How long?',issue:'Clarify the duration.'}]};
const actualGate=analysis=>hasUsableReport({...source,analysis:{...analysis,version:3}});
assert(actualGate(realValid));assert(!actualGate({...realValid,score:99}));
const validated=await firstAvailable(AI_ORDER,{gemini:async()=>realValid,openrouter:async()=>new Promise(()=>{})},source,async()=>true,{improvementMs:10,hedgeMs:50,isUsable:actualGate});
assert.equal(validated.provider,'gemini');assert(actualGate(validated.value));

// A credible early score returns after the bounded improvement window even
// when another provider never responds; no third provider is dispatched.
let calls=[];
let t=Date.now();
let result=await firstAvailable(AI_ORDER,{gemini:async()=>{calls.push('gemini');return partial},openrouter:async()=>{calls.push('openrouter');return new Promise(()=>{})},cloudflare:async()=>{calls.push('cloudflare');return complete}}, {},async()=>true,{hedgeMs:200,improvementMs:30,isUsable:gate});
assert.equal(result.provider,'gemini'); assert.equal(result.value.score,48); assert.equal(result.value.semantic[0].id,'s48-0');assert.deepEqual(calls,['gemini','openrouter']);assert(Date.now()-t<300);
calls=[];
result=await firstAvailable(AI_ORDER,{gemini:async()=>{calls.push('gemini');return partial},openrouter:async()=>{calls.push('openrouter');return new Promise(()=>{})},cloudflare:async()=>{calls.push('cloudflare');return complete}}, {},async()=>true,{hedgeMs:20,improvementMs:20,isUsable:gate});
assert.equal(result.provider,'gemini');assert.deepEqual(calls,['gemini','openrouter'],'do not spend a third provider request exactly as the window ends');

// A better result arriving in the window remains paired with its own score.
result=await firstAvailable(AI_ORDER,{gemini:async()=>partial,openrouter:async()=>{await wait(10);return better},cloudflare:async()=>new Promise(()=>{})}, {},async()=>true,{hedgeMs:100,improvementMs:40,isUsable:gate});
assert.equal(result.provider,'openrouter');assert.equal(result.value.score,57);assert.equal(result.value.semantic[0].id,'s57-0');assert.equal(result.value.questions[0].question,'q57-0');

// A complete result returns immediately, without waiting for the deadline.
t=Date.now();result=await firstAvailable(AI_ORDER,{gemini:async()=>partial,openrouter:async()=>complete}, {},async()=>true,{hedgeMs:100,improvementMs:300,isUsable:gate});assert.equal(result.provider,'openrouter');assert(Date.now()-t<200);

// An unscored or invalid score must not start the clock or suppress backup.
t=Date.now();result=await firstAvailable(AI_ORDER,{gemini:async()=>report(45,3,3,false),openrouter:async()=>{await wait(40);return complete}}, {},async()=>true,{hedgeMs:100,improvementMs:10,isUsable:gate});assert.equal(result.provider,'openrouter');assert(Date.now()-t>=35);
result=await firstAvailable(AI_ORDER,{gemini:async()=>noScore,openrouter:async()=>{await wait(30);return complete}}, {},async()=>true,{hedgeMs:100,improvementMs:10,isUsable:gate});assert.equal(result.provider,'openrouter');

// An abandoned in-flight Gemini 503 is handled and cannot trigger a retry.
calls=[];let rejectGemini;const later=new Promise((_,reject)=>rejectGemini=reject);let unhandled=[];const listener=error=>unhandled.push(error);process.on('unhandledRejection',listener);
try {
 result=await firstAvailable(AI_ORDER,{gemini:async()=>{calls.push('gemini');return later},openrouter:async()=>{calls.push('openrouter');return partial},cloudflare:async()=>new Promise(()=>{})}, {},async()=>true,{hedgeMs:5,improvementMs:20,isUsable:gate});
 assert.equal(result.provider,'openrouter');rejectGemini(new Unavailable('HTTP_503'));await wait(20);assert.deepEqual(calls,['gemini','openrouter']);assert.deepEqual(unhandled,[]);
} finally {process.removeListener('unhandledRejection',listener)}
console.log('Bounded improvement preserves grounded scores, fallback, and late-call safety.');
