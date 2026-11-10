import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const listing={title:'String Swing Wall Mount Banjo Hanger',bullets:['Made in the U.S.A','Yoke pivots to cradle the instruments headstock'],textComplete:false};
const answer={semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>({question:`Buyer question ${i}?`,priority:'should',status:'insufficient'}))};
answer.semantic[10]={id:'differentiation',status:'partial',evidence:'Made in the U.S.A',issue:'Explain why the U.S.A origin matters to buyers.'};
const fetcher=async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(answer)}]}}]});
const result=await gemini('fake',fetcher)(listing);
assert.equal(result.semantic.length,0,'Generic prompts do not become listing-specific findings');
assert.equal(result.score,null,'A filtered finding cannot make an incomplete assessment appear complete');
console.log('Generic origin finding rejected without creating a substitute.');
