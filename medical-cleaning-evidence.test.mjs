import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const base=()=>({semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Buyer question ${i}?`,priority:'must',status:'insufficient'}))});
const run=(out,listing)=>gemini('unused',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(out)}]}}]}))(listing);
const source='Snoring relief nose strips plus cleansing wipes';
const listing={title:source,bullets:[],textComplete:false};
for(const status of ['partial','evident']){
 const data=base();data.questions[0]={question:'Can nasal strips help with sleep apnea?',priority:'must',status,evidence:'Snoring relief nose strips',issue:'Clarify if the strips help with sleep apnea.'};
 const result=await run(data,listing);
 assert.equal(result.assessmentStatuses.questions[0].status,'insufficient',`unmentioned sleep apnea is not supported as ${status}`);
}
const asthma=base();asthma.questions[0]={question:'Can this help people with asthma?',priority:'must',status:'partial',evidence:'Snoring relief nose strips',issue:'Clarify whether the strips help with asthma.'};
assert.equal((await run(asthma,listing)).assessmentStatuses.questions[0].status,'insufficient','an unrelated diagnosis is not inferred');
const sourced=base();sourced.questions[0]={question:'What does it say about sleep apnea?',priority:'must',status:'evident',evidence:'For sleep apnea, consult a healthcare professional'};
assert.equal((await run(sourced,{title:'For sleep apnea, consult a healthcare professional',bullets:[],textComplete:false})).assessmentStatuses.questions[0].status,'evident','a directly quoted source can support a question without adding a medical claim');
const cleaning=base();cleaning.questions[0]={question:'How do I clean the nasal strips?',priority:'must',status:'evident',evidence:'plus cleansing wipes'};
assert.equal((await run(cleaning,listing)).assessmentStatuses.questions[0].status,'insufficient','wipes alone do not answer how to clean the product');
const instructions=base();instructions.questions[0]={question:'How do I clean the nasal strips?',priority:'must',status:'evident',evidence:'Wash the nasal strips using mild soap'};
assert.equal((await run(instructions,{title:'Wash the nasal strips using mild soap',bullets:[],textComplete:false})).assessmentStatuses.questions[0].status,'evident','explicit product cleaning instructions remain usable');
console.log('Medical-condition and product-cleaning claims require direct supporting evidence.');

const duration=base();duration.questions[0]={question:'How long do the strips stay securely in place?',priority:'must',status:'evident',evidence:'stays secure during movement'};
assert.equal((await run(duration,{title:'stays secure during movement',bullets:[],textComplete:false})).assessmentStatuses.questions[0].status,'insufficient');
const timed=base();timed.questions[0]={question:'How long can it be worn?',priority:'must',status:'evident',evidence:'Wear for up to 8 hours'};
assert.equal((await run(timed,{title:'Wear for up to 8 hours',bullets:[],textComplete:false})).assessmentStatuses.questions[0].status,'evident');
