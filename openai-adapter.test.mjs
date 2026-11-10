import assert from 'node:assert/strict';
import {openAI} from './analysis-providers.mjs';
import {AI_ORDER, Unavailable, firstAvailable} from './fallback.mjs';

assert.deepEqual(AI_ORDER,['gemini','openrouter','cloudflare']);
let called=0;
const adapter=openAI('test-key',async (url,opts)=>{
 called++;
 assert.equal(url,'https://api.openai.com/v1/chat/completions');
 const body=JSON.parse(opts.body);
 assert.equal(body.model,'gpt-5.4-mini');
 assert.equal(body.reasoning_effort,'low');
 assert.equal('temperature' in body,false);
 assert.equal(body.response_format.type,'json_object');
 assert(!JSON.stringify(body).includes('person@example.com'));
 return new Response(JSON.stringify({choices:[{message:{content:'{}'}}]}),{status:200});
});
await assert.rejects(()=>adapter({title:'Example listing',bullets:[],email:'person@example.com'}),{name:'Error',message:'INVALID_ANALYSIS'});
assert.equal(called,1);
const badJson=openAI('test-key',async()=>new Response(JSON.stringify({choices:[{message:{content:'{'}}]}),{status:200}));
await assert.rejects(()=>badJson({title:'Example listing',bullets:[]}),{name:'Error',message:'BAD_JSON'});
let disabledCalls=0;
const result=await firstAvailable(AI_ORDER,{openai:async()=>{disabledCalls++;throw new Error('OpenAI must not run')},gemini:async()=>({score:60,semantic:[],questions:[]})},{},async()=>true,{hedgeMs:1000});
assert.equal(result.provider,'gemini');
await assert.rejects(()=>firstAvailable(AI_ORDER,{openai:async()=>{disabledCalls++;throw new Error('OpenAI must not run')}},{},async()=>true),Unavailable);
assert.equal(disabledCalls,0,'OpenAI remains unused even if an old adapter is present');
console.log('OpenAI is excluded from the active provider order.');
