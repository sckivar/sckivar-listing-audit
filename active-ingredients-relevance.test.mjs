import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const base=()=>({semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Buyer question ${i}?`,priority:'should',status:'insufficient'}))});
const run=async(listing,entry)=>{
  const result=base();result.questions[0]=entry;
  const fetcher=async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(result)}]}}]})});
  return gemini('fake',fetcher)(listing);
};
const listing={title:'HikeGoo friction cream for hiking',bullets:['Long-Lasting, Sweat-Resistant Cream'],textComplete:false};
const questionable={question:'What are the active ingredients responsible for preventing friction and chafing?',priority:'must',status:'partial',evidence:'Long-Lasting, Sweat-Resistant Cream',issue:'Clarify the key active ingredients in the captured text so shoppers with sensitive skin can verify skin compatibility before purchase.'};
let report=await run(listing,questionable);
assert.equal(report.questions.length,0,'A friction-cream claim does not establish active ingredients');
report=await run({title:'Active ingredients: zinc oxide and titanium dioxide',bullets:[],textComplete:false},{question:'What does each active ingredient do?',priority:'should',status:'partial',evidence:'Active ingredients: zinc oxide and titanium dioxide',issue:'Explain the role of each named active ingredient.'});
assert.equal(report.questions.length,1,'An actual active-ingredient claim may support a relevant question');
report=await run(listing,{question:'How should it be applied?',priority:'must',status:'partial',evidence:'Long-Lasting, Sweat-Resistant Cream',issue:'Clarify application guidance for a longer activity.'});
assert.equal(report.questions.length,1,'The rule does not suppress unrelated supported questions');
console.log('Active-ingredient findings require a relevant listing claim.');
