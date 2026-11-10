import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';
import {facts} from './test-distinct-facts.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const excerpt='Each box contains strips plus cleansing wipes';
const longExcerpt=`${excerpt} for convenient application`;
const listing={title:'Example product',bullets:[...facts,longExcerpt],textComplete:false};
const make=()=>({
 semantic:ids.map((id,i)=>({id,status:'evident',evidence:facts[i]})),
 questions:Array.from({length:10},(_,i)=>({question:`Specific buyer question ${i}?`,priority:'must',status:'evident',evidence:facts[i]}))
});
const duplicate=make();
duplicate.semantic[9]={id:'specification',status:'partial',evidence:excerpt,issue:'Clarify the exact quantity of strips and wipes in each box.'};
duplicate.questions[0]={question:'How many strips and wipes come in each box?',priority:'must',status:'partial',evidence:longExcerpt,issue:'Clarify the strip and wipe count in the package.'};
const baseline=structuredClone(duplicate);baseline.semantic[9]={id:'specification',status:'insufficient'};
const distinct=structuredClone(duplicate);
distinct.questions[0]={...distinct.questions[0],question:'How many wipes come in each box?',issue:'Clarify the wipe count in the package.'};
const run=o=>gemini('unused',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(o)}]}}]}))(listing);
const a=await run(baseline),b=await run(duplicate),c=await run(distinct);
assert.ok(Number.isInteger(a.score),'the baseline satisfies the evidence coverage rule');
assert.equal(b.score,a.score,'the same count concern with overlapping evidence is not scored twice');
assert.deepEqual(b.scoreCoverage,a.scoreCoverage,'the duplicate does not count toward assessment coverage');
assert.ok(Number.isInteger(c.score)&&c.score<a.score,'different count concerns remain separately scored');
console.log('Overlapping repeated concerns do not affect the score twice; distinct count concerns remain.');
