import assert from 'node:assert/strict';
import {topicalUsageFinding} from './topical-usage-finding.mjs';
const model=()=>[{id:'capability',status:'evident',evidence:'Hair care treatment'}];
const base={title:'Ovation Hair Therapy Treatment',bullets:['Use 2–3 times per week with your favorite shampoo and conditioner.'],description:'For best results, avoid overuse.',textComplete:false};
const finding=topicalUsageFinding(base,model(),[]);
assert.equal(finding?.evidence,'Use 2–3 times per week');
assert.match(finding.issue,/If this is not already explained elsewhere/);
assert.match(finding.issue,/how much product to apply each time/);
assert.doesNotMatch(finding.issue,/\b(?:safe|dose|dosage|missing|must|will)\b/i);
for(const directions of ['Apply two pumps to damp hair.','Use 3 drops on the scalp.','Massage a pea-sized amount into hair.','Adjust the amount depending on hair length.','Apply a small amount to hair.','Apply until hair is fully saturated.'])
 assert.equal(topicalUsageFinding({...base,description:directions},model(),[]),null,`does not flag supplied directions: ${directions}`);
assert.equal(topicalUsageFinding({...base,title:'Dietary supplement',bullets:['Take capsules 2–3 times per week.']},model(),[]),null,'no oral dosage advice');
assert.equal(topicalUsageFinding({...base,title:'Medicated scalp treatment',description:'Drug Facts'},model(),[]),null,'no drug dosage advice');
assert.equal(topicalUsageFinding({...base,bullets:['Do not use 2–3 times per week.']},model(),[]),null,'a warning is not an instruction');
assert.equal(topicalUsageFinding({...base,bullets:['Not recommended to use 2–3 times per week.']},model(),[]),null,'a recommendation against use is not a positive direction');
assert.equal(topicalUsageFinding(base,model(),[{status:'partial',question:'How much should I apply each time?',issue:'Clarify the amount per application.'}]),null,'does not duplicate an existing buyer question');
assert.equal(topicalUsageFinding(base,[{id:'capability',status:'partial',issue:'Clarify how the product is used.'}],[]),null,'does not replace an existing semantic opportunity');
assert.equal(topicalUsageFinding({...base,bullets:['Use frequently for best results.']},model(),[]),null,'requires a specific captured frequency');
