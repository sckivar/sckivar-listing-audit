import assert from 'node:assert/strict';
import {scopedScore} from './scoped-score.mjs';
import {validCoverage} from './report-compat.mjs';
import {facts} from './test-distinct-facts.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const make=(n,m,semUnique=5,qUnique=5)=>({
 semantic:ids.map((id,i)=>({id,status:i<n?(i===0?'partial':'evident'):'insufficient',evidence:facts[i%semUnique]})),
 questions:Array.from({length:10},(_,i)=>({question:`Product-specific question ${i}?`,priority:i<5?'must':'should',status:i<m?(i===0?'partial':'evident'):'insufficient',evidence:facts[i%qUnique]})),
 sourceFields:facts,
});
const good=scopedScore(make(7,6));
assert.equal(good.basis.semantic.assessed,7);assert.equal(good.basis.questions.assessed,6);
assert.equal(good.basis.semanticDistinctExcerpts,5);assert.equal(good.basis.questionDistinctExcerpts,5);
assert.ok(Number.isInteger(good.score),'seven grounded semantic checks with five distinct excerpts in each section receive a preliminary score');
assert.equal(validCoverage(good.basis),true,'server accepts the same supported coverage');
for(const [description,input] of [
 ['fewer than seven semantic checks',make(6,6)],
 ['fewer than five questions',make(7,4)],
 ['fewer than five independent semantic excerpts',make(7,6,4,5)],
 ['fewer than five independent question excerpts',make(7,6,5,4)],
]) {const result=scopedScore(input);assert.equal(result.score,null,description);assert.equal(validCoverage(result.basis),false,`server rejects ${description}`)}
const existing=scopedScore(make(8,5,4,4));assert.ok(Number.isInteger(existing.score),'previously accepted 8-check coverage remains accepted');assert.equal(validCoverage(existing.basis),true);
const narrow=scopedScore(make(9,4,6,4));assert.ok(Number.isInteger(narrow.score),'four independent buyer questions can support a narrower score when nine semantic checks have six independent excerpts');assert.equal(validCoverage(narrow.basis),true);
for(const input of [make(8,4,6,4),make(9,4,5,4),make(9,3,6,3)]){const result=scopedScore(input);assert.equal(result.score,null,'narrow coverage still requires strong semantic evidence and four independent questions');assert.equal(validCoverage(result.basis),false)}
console.log('Evidence coverage supports seven semantic checks only with five independent excerpts per section; lower coverage is rejected.');
