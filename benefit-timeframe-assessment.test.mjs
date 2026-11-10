import assert from 'node:assert/strict';
import {cloudflareBinding} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const title='Ovation Hair Cell Therapy Hair Growth & Scalp Treatment for Men & Women - For All Hair Types, Helps Reduce Breakage & Split Ends - No Minoxidil, Sulfates, or Parabens - with Biotin, B5, Aloe (12 oz)';
const base={title,bullets:['A protein hair treatment used 2-3 times weekly.','Overuse may result in dryness; reduce frequency if this occurs.'],description:'Directions: Use 2-3 times per week. Prepare hair by washing with an Ovation Hair Shampoo. Place a quarter to half dollar size amount (depending on hair length). Massage into scalp. Leave on for 3-5 minutes and rinse thoroughly. Follow with Conditioner.',supplementText:'Safe to use with hair loss medications or supplements. For Brazilian Blowouts or Keratin-treated hair, consult with your stylist before incorporating Cell Therapy into your hair care routine.',textComplete:false};
const response=()=>({semantic:ids.map(id=>({id,status:id==='timing'||id==='capability'?'evident':'insufficient',...(['timing','capability'].includes(id)?{evidence:'Use 2-3 times per week'}:{})})),questions:Array.from({length:10},(_,i)=>i===0?{question:'Can this be used with other hair growth treatments?',priority:'must',status:'partial',evidence:'Safe to use with hair loss medications or supplements',issue:'Clarify how the treatment fits alongside other kinds of hair growth products.'}:{question:`Other buyer question ${i}?`,priority:'should',status:'insufficient'})});
const run=(input,output=response())=>cloudflareBinding({run:async()=>({response:JSON.stringify(output)})})(input);
const result=await run(base);
assert.equal(result.assessmentStatuses.semantic.capability,'evident','a captured per-use amount is not incorrectly flagged');
assert.equal(result.assessmentStatuses.semantic.timing,'partial');
assert.equal(result.semantic.find(x=>x.id==='timing')?.evidence,'Helps Reduce Breakage');
assert.match(result.semantic.find(x=>x.id==='timing')?.issue,/using evidence you can support/);
assert.equal(result.score,null,'insufficient evidence does not produce an artificial score');
const answered=await run({...base,description:base.description+' Users noticed less breakage after four weeks.'});
assert.equal(answered.assessmentStatuses.semantic.timing,'evident','an existing benefit timeframe is respected');
const duplicate=response();duplicate.questions[1]={question:'How long until I see reduced breakage?',priority:'should',status:'partial',evidence:'Helps Reduce Breakage',issue:'Clarify the expected timeframe for reduced breakage.'};
const noDup=await run(base,duplicate);
assert.equal(noDup.assessmentStatuses.semantic.timing,'evident','an existing timing question is not duplicated in the COSMO section');
