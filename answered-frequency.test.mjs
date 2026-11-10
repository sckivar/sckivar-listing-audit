import assert from 'node:assert/strict';
import {gemini,openRouter,cloudflareBinding} from './analysis-providers.mjs';
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
for (const evidence of ['Apply morning and night','Apply twice a day','Use AM and PM']) {
 const output={semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>i?{question:'Other buying question '+i+'?',priority:'should',status:'insufficient'}:{question:'How often should I apply this face cream?',priority:'must',status:'partial',evidence,issue:'Clarify the optimal application frequency.'})};
 const reply=JSON.stringify(output),listing={title:'Face Cream',bullets:[evidence],textComplete:false};
 const results=await Promise.all([gemini('fake',async()=>Response.json({candidates:[{content:{parts:[{text:reply}]}}]}))(listing),openRouter('fake',async()=>Response.json({choices:[{message:{content:reply}}]}))(listing),cloudflareBinding({run:async()=>({response:reply})})(listing)]);
 for(const result of results){assert.equal(result.assessmentStatuses.questions[0].status,'evident');assert.equal(result.questions.length,0);}
}
console.log('All AI adapters recognize stated application frequency instead of inventing a gap.');
