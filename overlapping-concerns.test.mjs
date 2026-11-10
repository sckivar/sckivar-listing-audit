import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const evidence='Every box includes Pneuma Performance Powerlite athletic nasal strips plus cleansing wipes';
const listing={title:'Pneuma nasal strips',bullets:[`${evidence} for fast, mess-free application`],textComplete:false};
const output={semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Specific question ${i}?`,priority:'must',status:'insufficient'}))};
output.semantic[9]={id:'specification',status:'partial',evidence,issue:'Clarify the exact quantity of strips and cleansing wipes included in each box so shoppers understand the total supply they are purchasing.'};
output.questions[0]={question:'How many nasal strips and cleansing wipes are included in each box?',priority:'must',status:'partial',evidence:`${evidence} for fast, mess-free application`,issue:'Clarify the specific count of strips and wipes in the captured text so shoppers know the exact package contents.'};
const run=o=>gemini('unused',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(o)}]}}]}))(listing);
let result=await run(output);
assert.equal(result.semantic.length,0,'the same package-count gap is not repeated');
assert.equal(result.questions.length,1,'the buyer question is retained');

const distinctCount=structuredClone(output);
distinctCount.questions[0].question='How many cleansing wipes are included?';
distinctCount.questions[0].issue='Clarify the wipe count so buyers understand the supply.';
result=await run(distinctCount);
assert.equal(result.semantic.length,1,'separate strip-and-wipe versus wipe-only counts remain distinct');

const weight=structuredClone(output);
weight.questions[0].question='What is the net weight?';
weight.questions[0].issue='Clarify net weight for buyers.';
result=await run(weight);
assert.equal(result.semantic.length,1,'weight is not confused with count when the same evidence is cited');

const differentEvidence=structuredClone(output);
differentEvidence.questions[0].evidence='for fast, mess-free application';
result=await run(differentEvidence);
assert.equal(result.semantic.length,1,'non-overlapping evidence is not deduplicated from its concern key alone');

const alternateQuestions=structuredClone(output);
alternateQuestions.questions[1]={question:'How long does it last?',priority:'must',status:'partial',evidence,issue:'Clarify how many hours it lasts so shoppers can plan ahead.'};
alternateQuestions.questions[2]={question:'Is it suitable for sensitive skin?',priority:'must',status:'partial',evidence,issue:'Clarify sensitive skin suitability for the intended user.'};
alternateQuestions.questions[3]={question:'What strip dimensions are available?',priority:'should',status:'partial',evidence,issue:'Clarify the product dimensions so buyers can judge fit.'};
result=await run(alternateQuestions);
assert.equal(result.semantic.length,1,'the sole semantic finding is kept when other distinct questions exist');
assert.deepEqual(result.questions.map(q=>q.question),['How long does it last?','Is it suitable for sensitive skin?','What strip dimensions are available?'],'the duplicate question is replaced by distinct must-first alternatives');
assert.equal(result.questionsTotal,3,'totals do not promise a duplicate as an additional opportunity');
console.log('Repeated concern and overlapping evidence are deduplicated; distinct concerns remain visible.');
