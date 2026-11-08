import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const output={semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Buyer question ${i}?`,priority:'should',status:'insufficient'}))};
output.questions[0]={question:'What wall surfaces work with the included mounting hardware?',priority:'must',status:'opportunity',evidence:'Wall Mount Banjo Hanger',issue:'Clarify which wall surfaces are suitable for the included mounting hardware.'};
const fetcher=async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]});
const model=gemini('fake',fetcher);
const base={title:'String Swing Wall Mount Banjo Hanger',bullets:[],textComplete:false};
assert.equal((await model(base)).questions.length,0,'An uncaptured accessory cannot be assumed to be included');
assert.equal((await model({...base,bullets:['Mounting screws included with this hanger.']})).questions.length,1,'Explicitly included hardware remains assessable');
output.questions[0]={...output.questions[0],question:'Which mounting hardware is included?',issue:'Clarify which mounting hardware is included.'};
assert.equal((await model(base)).questions.length,1,'A question about inclusion may be asked without claiming it');
output.questions[0]={question:'How frequently should mounting hardware be checked?',priority:'should',status:'opportunity',evidence:'Wall Mount Banjo Hanger',issue:'Clarify the expected frequency of maintenance required for mounting hardware.'};
assert.equal((await model(base)).questions.length,0,'A generic product name cannot imply a maintenance requirement');
output.questions[0].evidence='Periodic inspection is recommended';
assert.equal((await model({...base,bullets:['Periodic inspection is recommended']})).questions.length,1,'A real inspection claim can support a question about frequency');
