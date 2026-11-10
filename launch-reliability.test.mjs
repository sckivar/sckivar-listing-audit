import assert from 'node:assert/strict';
import {firstAvailable,AI_ORDER,Unavailable} from './fallback.mjs';
import {hasCompletedAnalysis,ANALYSIS_REVISION} from './report-compat.mjs';
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const qs=Array.from({length:10},(_,i)=>({question:'Product buying question '+i+'?',status:'evident'}));
const report={scorePolicyRevision:6,score:56,textScore:70,analysisRevision:ANALYSIS_REVISION,analysisRulesVersion:3,scoreMethod:'preliminary-80-v1',sourceTextComplete:false,scoreCoverage:{semantic:{assessed:8,applicable:11,unknown:3},questions:{assessed:6,applicable:10,unknown:4},semanticDistinctExcerpts:5,questionDistinctExcerpts:4},assessmentStatuses:{semantic:Object.fromEntries(ids.map(x=>[x,'evident'])),questions:qs},semantic:[{id:'timing',status:'partial',evidence:'Long lasting hydration throughout your day',issue:'Specify the duration of the hydration claim.'}],questions:[{question:'How much cream is recommended per application?',priority:'should',status:'partial',evidence:'Apply morning and night',issue:'Clarify the recommended amount per application.'}]};
assert.equal(hasCompletedAnalysis(report),true);
const stale={...report,questions:[{...report.questions[0],question:'How often should I apply the cream?',issue:'Clarify the optimal application frequency.'}]};
assert.equal(hasCompletedAnalysis(stale),false,'stale report cannot claim a supplied frequency is missing');
let calls=[];const opts={hedgeMs:50,improvementMs:0,isUsable:hasCompletedAnalysis};
const result=await firstAvailable(AI_ORDER,{gemini:async()=>{calls.push('gemini');return report},openrouter:async()=>{calls.push('openrouter');throw Error('unnecessary backup')},cloudflare:async()=>{calls.push('cloudflare');throw Error('unnecessary backup')}},{},async()=>true,opts);
assert.equal(result.provider,'gemini');assert.equal(calls.join(','),'gemini','a usable minimum report needs no extra AI calls');
calls=[];const backup=await firstAvailable(AI_ORDER,{gemini:async()=>{calls.push('gemini');throw new Unavailable('HTTP_429')},openrouter:async()=>{calls.push('openrouter');throw new Unavailable('HTTP_402')},cloudflare:async()=>{calls.push('cloudflare');return report}},{},async()=>true,opts);
assert.equal(backup.provider,'cloudflare');assert.equal(calls.join(','),'gemini,openrouter,cloudflare');
const invalid=await firstAvailable(AI_ORDER,{gemini:async()=>stale,cloudflare:async()=>report},{},async()=>true,opts);assert.equal(invalid.provider,'cloudflare');
console.log('Fast verified report return, quota fallback, and stale false-gap rejection passed.');

let freeCalls=[];const freeResult=await firstAvailable(AI_ORDER,{gemini:async()=>{freeCalls.push('gemini');throw new Unavailable('HTTP_429')},gemini_lite:async()=>{freeCalls.push('gemini_lite');return report},openrouter:async()=>{throw Error('unnecessary request')}},{},async()=>true,opts);assert.equal(freeResult.provider,'gemini_lite');assert.equal(freeCalls.join(','),'gemini,gemini_lite');
const scheduleGap={...report,semantic:[{id:'timing',status:'partial',evidence:'Morning and night',issue:'Clarify how long the effects of the face cream last.'}]};assert.equal(hasCompletedAnalysis(scheduleGap),false);

// A supported assessment is valid even when one section has no proven gap.
const noSemanticGap={...report,semantic:[]};assert.equal(hasCompletedAnalysis(noSemanticGap),true);
const allClear={...report,score:80,textScore:100,semantic:[],questions:[]};assert.equal(hasCompletedAnalysis(allClear),true);
const sparse={...report,scoreCoverage:{...report.scoreCoverage,semantic:{assessed:2,applicable:11,unknown:9}}};assert.equal(hasCompletedAnalysis(sparse),false);
const noGapFallback=await firstAvailable(AI_ORDER,{gemini:async()=>noSemanticGap},{},async()=>true,opts);assert.equal(noGapFallback.value.score,56);
console.log('Supported scores survive zero displayed gaps; inadequate evidence still rejected.');

const balanced=await firstAvailable(AI_ORDER,{gemini:async()=>({...allClear}),gemini_lite:async()=>report},{},async()=>true,opts);assert.equal(balanced.provider,'gemini_lite','No-gap result must not suppress a useful balanced backup');
