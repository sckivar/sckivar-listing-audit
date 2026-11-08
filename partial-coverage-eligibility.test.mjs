import assert from 'node:assert/strict';
import {scopedScore} from './scoped-score.mjs';
import {validCoverage} from './report-compat.mjs';
import {facts} from './test-distinct-facts.mjs';
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const make=(n,m,semUnique=5,qUnique=5)=>({
 semantic:ids.map((id,i)=>({id,status:i<n?(i===0?'partial':'evident'):'insufficient',evidence:facts[i%semUnique]})),
 questions:Array.from({length:10},(_,i)=>({question:'Product-specific question '+i+'?',priority:i<5?'must':'should',status:i<m?(i===0?'partial':'evident'):'insufficient',evidence:facts[i%qUnique]})),
 sourceFields:facts,
});
const good=scopedScore(make(7,6));
assert.equal(good.basis.semantic.assessed,7); assert.equal(good.basis.questions.assessed,6);
assert.equal(good.basis.semanticDistinctExcerpts,5); assert.equal(good.basis.questionDistinctExcerpts,5);
assert.ok(Number.isInteger(good.score)); assert.equal(validCoverage(good.basis),true);
for(const [description,input] of [['fewer semantic checks',make(6,6)],['fewer questions',make(7,4)],['fewer semantic excerpts',make(7,6,4,5)],['fewer question excerpts',make(7,6,5,4)]]) {const result=scopedScore(input);assert.equal(result.score,null,description);assert.equal(validCoverage(result.basis),false,description)}
const existing=scopedScore(make(8,5,4,4)); assert.ok(Number.isInteger(existing.score)); assert.equal(validCoverage(existing.basis),true);
