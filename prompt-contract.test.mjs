import assert from 'node:assert/strict';import {gemini} from './analysis-providers.mjs';
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const reply={semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Specific buyer question ${i}?`,priority:'should',status:'insufficient'}))};let request;
const fake=async(_url,opts)=>{request=JSON.parse(opts.body);return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(reply)}]}}]})}};
await gemini('private-test-key',fake)({title:'Example salmon treats',bullets:['Single ingredient salmon'],email:'private@example.test',textComplete:false});
const instruction=request.systemInstruction.parts[0].text;assert.match(instruction,/up to three distinct, evidence-backed opportunities per section/);assert.match(instruction,/check the entire supplied text for an answer before flagging a gap/);assert.match(instruction,/do not invent a finding to fill a quota/);assert(!JSON.stringify(request).includes('private@example.test'));
console.log('Prompt requests grounded distinct findings, checks contradictions, and omits lead email.');
