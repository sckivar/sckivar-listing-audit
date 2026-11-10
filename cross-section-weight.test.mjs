import assert from 'node:assert/strict';
import {samePackageWeightConcern} from './duplicated-weight-concern.mjs';
const semantic={id:'specification',evidence:'100% FREEZE DRIED WILD CAUGHT ALASKAN SALMON',issue:'If this is not already clear elsewhere on the product page, clarify the net weight or package size in the captured text so shoppers can understand how many ounces or pounds of treats are included in each purchase.'};
const question={question:'What is the total weight or count of the package?',evidence:'Freeze Dried Wild Caught Alaskan Salmon A Better Treat Single Ingredient Cat and Dog Treats',issue:'Clarify the product dimensions or net weight in the captured text so shoppers can evaluate value and storage needs accurately.'};
assert.equal(samePackageWeightConcern(semantic,question),true,'the same net-weight issue stays duplicate despite a different excerpt and mixed wording');
assert.equal(samePackageWeightConcern(semantic,{question:'How many treats are included?',issue:'Clarify the number of treats in the package.'}),false,'count alone is distinct from net weight');
assert.equal(samePackageWeightConcern(semantic,{question:'What are the product dimensions?',issue:'Clarify the physical dimensions.'}),false,'dimensions alone are distinct from net weight');
assert.equal(samePackageWeightConcern(semantic,{question:'What is the shipping weight?',issue:'Clarify the total shipping weight.'}),false,'shipping weight is not the contents weight');
assert.equal(samePackageWeightConcern(semantic,{question:'What is the weight per treat?',issue:'Clarify the weight per treat.'}),false,'per-treat weight is not total package weight');
assert.equal(samePackageWeightConcern({issue:'Clarify the combined weight of the bundle.'},{question:'What is the net weight of each serving?',issue:'Clarify the net weight per serving.'}),false,'bundle and serving weight are distinct');
console.log('Package net-weight duplicates are identified without conflating count, dimensions, shipping or serving weight.');

// Run the real Gemini response parser and ranking logic with a fake model
// response, using the wording and distinct excerpts observed in the report.
const {gemini}=await import('./analysis-providers.mjs');
const {facts}=await import('./test-distinct-facts.mjs');
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const listing={title:question.evidence,bullets:[...facts,semantic.evidence],textComplete:false};
const answer={semantic:ids.map((id,i)=>({id,status:'evident',evidence:facts[i]})),questions:Array.from({length:10},(_,i)=>({question:`Distinct shopper question ${i}?`,priority:'must',status:'evident',evidence:facts[i]}))};
answer.semantic[9]={...semantic,status:'partial'};answer.questions[0]={...question,status:'partial',priority:'must'};
const parse=output=>gemini('fake',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]}))(listing);
const dedup=await parse(structuredClone(answer));
assert.equal(dedup.semantic.length+dedup.questions.length,1,'the repeated package-weight issue appears just once across both sections');
const justQuestion=structuredClone(answer);justQuestion.semantic[9]={id:'specification',status:'insufficient'};
const baseline=await parse(justQuestion);
assert.equal(dedup.score,baseline.score,'the repeated package-weight issue does not lower the score twice');
assert.deepEqual(dedup.scoreCoverage,baseline.scoreCoverage,'a duplicate issue does not increase the count of assessed checks');
const separate=structuredClone(answer);separate.questions[0]={...question,question:'How many treats are in the package?',issue:'Clarify the count of treats in the package so shoppers can compare options.',status:'partial',priority:'must'};
const distinct=await parse(separate);
assert.equal(distinct.semantic.length+distinct.questions.length,2,'a count-only question stays distinct from package weight');
console.log('Real parser and scoring suppress cross-section package-weight duplicates, preserving distinct count questions.');
