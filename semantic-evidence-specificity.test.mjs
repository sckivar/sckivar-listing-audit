import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const make=()=>({semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Buyer question ${i}?`,priority:'must',status:'insufficient'}))});
const listing={title:'Extra strength product for active use',bullets:['Extra strength adhesive that stays secure during movement.'],textComplete:false};
let request;
const run=output=>gemini('unused',async(_url,options)=>{request=JSON.parse(options.body);return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]})})(listing);
const weak=make();weak.semantic[10]={id:'differentiation',status:'evident',evidence:'Extra strength'};weak.questions[0]={...weak.questions[0],status:'evident',evidence:'the'};
let result=await run(weak);
assert.equal(result.assessmentStatuses.semantic.differentiation,'insufficient','a marketing adjective alone does not establish a specific differentiator');
assert.equal(result.assessmentStatuses.questions[0].status,'insufficient','a function word does not establish an answer');
assert.match(request.systemInstruction.parts[0].text,/practical meaning for that product/);
assert.match(request.systemInstruction.parts[0].text,/do not invent application instructions/);
const specific=make();specific.semantic[10]={id:'differentiation',status:'evident',evidence:'Extra strength adhesive that stays secure during movement'};
result=await run(specific);
assert.equal(result.assessmentStatuses.semantic.differentiation,'evident','a concrete claim is not rejected merely because it includes an adjective');
console.log('Generic excerpts cannot falsely establish semantic coverage; concrete claims remain eligible.');
