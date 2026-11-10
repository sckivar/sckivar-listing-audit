import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';
import {facts} from './test-distinct-facts.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const listing={title:'Example product',bullets:facts,textComplete:false};
const issue='Explain which version fits the buyer before purchase.';

// The second check is unsupported in baseline. Repeating the first issue
// under that second check must have the same scoring effect as excluding it.
function output(mode) {
 const build=(i)=>{
   let status=i===0?'partial':i===1?(mode==='excluded'?'insufficient':'partial'):'evident';
   if(mode==='excessive'&&i<5)status='partial';
   return {status,evidence:facts[i],...(status==='partial'?{issue:i===1&&mode==='distinct'?'Explain the size of the item for the buyer.':issue}:{})};
 };
 return {
   semantic:ids.map((id,i)=>({id,...build(i)})),
   questions:Array.from({length:10},(_,i)=>({question:`Buyer question ${i}?`,priority:'must',...build(i)}))
 };
}
async function check(mode) {
 return gemini('fake',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output(mode))}]}}]}))(listing);
}
const baseline=await check('excluded'), repeated=await check('repeated'), distinct=await check('distinct'), insufficient=await check('excessive');
assert.ok(Number.isInteger(baseline.score));
assert.equal(repeated.score,baseline.score,'Repeated text cannot create an additional score penalty or improve the denominator');
assert.equal(repeated.semanticTotal,0);
assert.equal(repeated.questionsTotal,1);
assert.ok(Number.isInteger(distinct.score) && distinct.score<baseline.score,'A distinct supported opportunity can affect the score');
assert.equal(distinct.semanticTotal,1,'A separate semantic finding can be retained');
assert.equal(distinct.questionsTotal,1,'The duplicate question is not repeated');
assert.equal(insufficient.score,77,'the six independently supported checks remain scoreable; duplicated issues do not earn coverage');
assert.equal(insufficient.diagnostics.scoreEvidence.semanticAssessed,6);
assert.equal(insufficient.diagnostics.scoreEvidence.questionsAssessed,6);
console.log('Duplicate issues are excluded from scoring, not converted to positive evidence.');
