import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
// Reproduces the relevant captured fields from the saved hammock assessment.
const listing={title:'Grand Trunk TrunkTech Single Hammock | 11 ft',bullets:[
 'Made with 40D 1.1 oz Diamond Ripstop Nylon for durability, breathability, and comfort',
 'Weighs only 11.7 oz and compresses to 4 x 4 x 6 for easy transport',
 '11 ft x 4 ft 10 in supports up to 500 lbs',
 'weather resistant fabric; reflective end-loops',
 'Includes two lightweight aluminum carabiners'
],description:'material: Nylon; color: Warm Gray/Yellow; product_dimensions: 132"L x 58"W; maximum_weight_recommendation: 500 pounds; item weight: 11.7 pounds',textComplete:false};
const modelOutput=()=>({semantic:ids.map(id=>({id,status:'evident',evidence:'Made with 40D 1.1 oz Diamond Ripstop Nylon'})),questions:Array.from({length:10},(_,i)=>i===0?{question:'Are tree straps included?',priority:'must',status:'partial',evidence:'Includes two lightweight aluminum carabiners',issue:'Clarify whether tree straps are included, so shoppers can plan how to hang the hammock.'}:{question:`Other buyer question ${i}?`,priority:'should',status:'insufficient'})});
const analyze=input=>gemini('unused',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(modelOutput())}]}}]}))(input);
const result=await analyze(listing);
const weather=result.semantic.find(item=>item.id==='situation');
assert.equal(result.assessmentStatuses.semantic.situation,'partial');
assert.equal(weather?.evidence,'weather resistant fabric');
assert.match(weather.issue,/If this is not already clear elsewhere on the page/i);
assert.match(weather.issue,/weather conditions this product is designed to handle/i);
assert.doesNotMatch(weather.issue,/listing (?:is missing|does not|lacks)/i,'partial captures must not assert a full-page omission');
assert.match(result.semantic.find(item=>item.id==='specification')?.issue,/11\.7 oz/,'the separate verified weight contradiction survives');
assert.ok(result.questions.some(item=>/tree straps/i.test(item.question)),'the independent accessory question remains visible');

const moreSpecific={...listing,bullets:listing.bullets.map(b=>b.startsWith('weather resistant')?b+'; suitable for light rain':b)};
const control=await analyze(moreSpecific);
assert.ok(!control.semantic.some(item=>item.id==='situation'),'an explicit condition suppresses this generic clarification');
