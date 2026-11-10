import assert from 'node:assert/strict';
import {cloudflareBinding} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const frequency='use 2-3 times per week';
const treatment='safe to use with hair loss medications or supplements';
const base={title:'Ovation Hair Cell Therapy Hair Growth Treatment',bullets:['A hair treatment for a regular routine.'],description:'',supplementText:`For best results, ${frequency} with your favorite Ovation Hair shampoo and conditioner. Overuse may result in dryness, reduce frequency if this occurs. Zero sulfates or parabens, minoxidil-free, and ${treatment}. For Brazilian Blowouts or Keratin-treated hair, consult with your stylist before incorporating Cell Therapy into your hair care routine.`,textComplete:false};
const model=()=>({semantic:ids.map(id=>({id,status:id==='capability'?'evident':'insufficient',...(id==='capability'?{evidence:frequency}:{})})),questions:Array.from({length:10},(_,i)=>i===0?{question:'Can this be used with other hair growth treatments?',priority:'must',status:'partial',evidence:treatment,issue:'Clarify how the treatment fits alongside other kinds of hair growth products.'}:{question:`Other buyer question ${i}?`,priority:'should',status:'insufficient'})});
const run=input=>cloudflareBinding({run:async()=>({response:JSON.stringify(model())})})(input);
const report=await run(base);
assert.equal(report.assessmentStatuses.semantic.capability,'partial');
assert.equal(report.semantic[0]?.evidence,frequency);
assert.match(report.semantic[0].issue,/If this is not already explained elsewhere/);
assert.match(report.semantic[0].issue,/how much product to apply each time/);
assert.ok(report.questions.some(q=>/other hair growth treatments/i.test(q.question)),'a different treatment type is not mistaken for an answered medication question');
assert.equal(report.score,null,'a generated finding does not fabricate a score with insufficient model coverage');

const known=await run({...base,supplementText:base.supplementText+' Apply two pumps each time.'});
assert.equal(known.assessmentStatuses.semantic.capability,'evident','known application quantity is not flagged');
assert.ok(!known.semantic.some(item=>/how much product/i.test(item.issue)));

const overbroad=model();overbroad.questions[0].status='evident';delete overbroad.questions[0].issue;
const guarded=await cloudflareBinding({run:async()=>({response:JSON.stringify(overbroad)})})(base);
assert.equal(guarded.assessmentStatuses.questions[0].status,'insufficient','a medication-only quote cannot establish that all other treatments are compatible');
