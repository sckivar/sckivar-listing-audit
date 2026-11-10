import assert from 'node:assert/strict';
import {cloudflareBinding,cloudflarePreviewModel} from './analysis-providers.mjs';
import {facts} from './test-distinct-facts.mjs';

const llama='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const gemma='@cf/google/gemma-4-26b-a4b-it';
const preview={PREVIEW_DISABLED:'true',PREVIEW_SAVED_TEST:'true',CF_AI_PREVIEW_MODEL:gemma};
assert.equal(cloudflarePreviewModel({}),llama);
assert.equal(cloudflarePreviewModel(preview),gemma);
assert.equal(cloudflarePreviewModel({...preview,PREVIEW_DISABLED:'false'}),llama,'production cannot inherit the preview model');
assert.equal(cloudflarePreviewModel({...preview,PREVIEW_SAVED_TEST:'false'}),llama,'only the saved-data preview may select a model');
assert.throws(()=>cloudflarePreviewModel({...preview,CF_AI_PREVIEW_MODEL:'arbitrary-provider-model'}),{message:'UNSUPPORTED_MODEL'});

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const response={semantic:ids.map((id,i)=>({id,status:'evident',evidence:facts[i]})),questions:Array.from({length:10},(_,i)=>i<5?{question:`Question ${i}?`,priority:'must',status:'evident',evidence:facts[i]}:{question:`Question ${i}?`,priority:'should',status:'insufficient'})};
const requests=[];
const binding={run:async(model,options)=>{requests.push({model,options});return {response:JSON.stringify(response)}}};
const listing={title:'Reusable insulated bottle',bullets:facts,textComplete:false,email:'private@example.test'};
await cloudflareBinding(binding)(listing);
await cloudflareBinding(binding,45000,cloudflarePreviewModel(preview))(listing);
assert.deepEqual(requests.map(x=>x.model),[llama,gemma]);
for(const request of requests){
 assert.equal(request.options.response_format.type,'json_object');
 assert(!JSON.stringify(request.options).includes('private@example.test'),'lead email is excluded from AI requests');
}
await assert.rejects(()=>cloudflareBinding(binding,45000,'arbitrary-provider-model')(listing),{message:'UNSUPPORTED_MODEL'});
assert.equal(requests.length,2,'unapproved model names never reach the binding');
console.log('Cloudflare model override is allowlisted and restricted to the saved-data preview.');
