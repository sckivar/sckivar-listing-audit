import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';
import {firstAvailable,AI_ORDER} from './fallback.mjs';

const secret='NEVER_LOG_PRIVATE_TEXT';
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const data={title:`Example product ${secret}`,bullets:['Each box includes strips and cleansing wipes for convenient use'],textComplete:false};
const output={semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Buyer question ${i}?`,priority:'must',status:'insufficient'}))};
const excerpt='Each box includes strips and cleansing wipes';
output.semantic[9]={id:'specification',status:'partial',evidence:excerpt,issue:'Clarify the quantity of strips and wipes included in the box.'};
output.questions[0]={question:'How many strips and wipes are included?',priority:'must',status:'partial',evidence:`${excerpt} for convenient use`,issue:'Clarify the count of strips and wipes included in the box.'};
const adapter=gemini('unused',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]}));
const logs=[],original=console.info;let result;
try{console.info=(...items)=>logs.push(items);result=await firstAvailable(AI_ORDER,{gemini:adapter},data,async()=>true);}finally{console.info=original}
const log=logs.find(args=>args[0]==='audit-ai-result');assert.ok(log,'safe diagnostic event is emitted');
const counts=JSON.parse(log[2]);
assert.equal(counts.semanticBefore.partial,1);assert.equal(counts.semanticAfter.partial,1);
assert.equal(counts.questionsBefore.partial,1);assert.equal(counts.questionsAfter.partial,1);
assert.equal(counts.semanticAccepted,1);assert.equal(counts.semanticAfterDedup,0);
assert.equal(counts.questionsAccepted,1);assert.equal(counts.questionsAfterDedup,1);
assert.equal(result.value.semantic.length,0,'fixture explains zero semantic findings as cross-section deduplication');
assert.ok(!JSON.stringify(logs).includes(secret),'no listing text appears in the diagnostic event');
console.log('Aggregate diagnostics distinguish model statuses, validation, and duplicate selection without logging content.');
