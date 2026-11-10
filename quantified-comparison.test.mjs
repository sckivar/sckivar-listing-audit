import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const base=()=>({semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Buyer question ${i}?`,priority:'should',status:'insufficient'}))});
const run=async(bullets,override=()=>{})=>{
  const out=base();override(out);
  const fetcher=async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(out)}]}}]})});
  return gemini('fake',fetcher)({title:'Salmon dog treats',bullets,textComplete:false});
};
let report=await run(['68% less saturated fat and avoids chemicals and antibiotics']);
assert.equal(report.analysisRevision,33,'Updated analyses carry the new cache revision');
assert.equal(report.semantic.length,1);
assert.equal(report.semantic[0].id,'differentiation');
assert.equal(report.semantic[0].evidence,'68% less saturated fat');
assert.match(report.semantic[0].issue,/if this is not already clear elsewhere/i);
assert.match(report.semantic[0].issue,/what the percentage is compared with/i);
assert.doesNotMatch(report.semantic[0].issue,/missing|absent/i);
report=await run(['68% less saturated fat and avoids chemicals and antibiotics','Over 61% more nutrients retained relative to dehydration or cooking']);
assert.equal(report.semantic[0]?.evidence,'68% less saturated fat','An unrelated reference must not suppress the fat comparison');
report=await run(['Over 61% more nutrients retained relative to dehydration or cooking','68% less saturated fat and avoids chemicals and antibiotics']);
assert.equal(report.semantic[0]?.evidence,'68% less saturated fat','An earlier unrelated comparison must not suppress the fat comparison');
for(const bullets of [
 ['68% less saturated fat than beef treats'],
 ['68% less saturated fat compared with conventional beef treats'],
 ['68% less saturated fat','Compared with conventional beef treats'],
 ['More nutrients retained relative to dehydration'],
 ['68% of ingredients are salmon'],
 ['This is not 68% less saturated fat'],
]){
 report=await run(bullets);
 assert.equal(report.semantic.length,0,`No invented comparison issue for ${bullets.join(' | ')}`);
}
report=await run(['68% less saturated fat'],out=>{out.questions[0]={question:'What is this compared with?',priority:'must',status:'partial',evidence:'68% less saturated fat',issue:'Clarify the comparison used for the percentage.'}});
assert.equal(report.semantic.length,0,'Do not duplicate an existing comparison question');
assert.equal(report.questions.length,1);
report=await run(['68% less saturated fat'],out=>{out.semantic[10].status='not_applicable'});
assert.equal(report.semantic.length,0,'Do not override a relationship classified as inapplicable');
console.log('Quantified comparisons require a captured claim and no supplied comparison reference.');
