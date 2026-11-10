import assert from 'node:assert/strict';
import {cloudflareBinding} from './analysis-providers.mjs';
import {facts} from './test-distinct-facts.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const questions=['What helps preserve drink temperature?','How does the lid close?','Where does the bottle fit?','What helps carry the bottle?','Can ice cubes fit inside?'];
const response={
 semantic:ids.map((id,i)=>({id,status:i===10?'partial':'evident',evidence:facts[i],...(i===10?{issue:'Clarify how the reusable bottle fits shoppers’ daily routines.'}:{})})),
 questions:Array.from({length:10},(_,i)=>i<5?{question:questions[i],priority:'must',status:'evident',evidence:facts[i]}:{question:`Additional shopper question ${i}?`,priority:'should',status:'insufficient'}),
};
let request;
const binding={run:async(model,options)=>{request={model,...options};return {response:JSON.stringify(response)}}};
const result=await cloudflareBinding(binding)({title:'Reusable insulated bottle',bullets:facts,textComplete:false,email:'private@example.test'});
const instruction=request.messages.find(x=>x.role==='system').content;
assert.match(instruction,/questions from distinct facts that the listing actually states/i);
assert.match(instruction,/clearly answers its question, mark it evident/i);
assert.match(instruction,/answers only part of a meaningful question, mark it partial/i);
assert.match(instruction,/no captured claim supports even a partial answer/i);
assert.doesNotMatch(instruction,/Use insufficient when the claim does not answer that exact question/);
assert(!JSON.stringify(request).includes('private@example.test'),'Lead email is excluded from the AI request');
assert.equal(result.scoreCoverage.questions.assessed,5,'Five independently supported questions count toward scoring');
assert.equal(result.scoreCoverage.questionDistinctExcerpts,5);
assert.ok(Number.isInteger(result.score),'A sufficiently supported partial listing is scored');
console.log('Cloudflare receives clear evidence-based question classification guidance.');
