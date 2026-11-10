import assert from 'node:assert/strict';
import {cloudflareBinding} from './analysis-providers.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const quote='For Brazilian Blowouts or Keratin-treated hair, consult with your stylist before incorporating Cell Therapy into your hair care routine.';
const source={title:'Ovation Hair Cell Therapy Scalp Treatment',bullets:['Use two to three times a week.'],supplementText:quote,textComplete:false};
const data={semantic:ids.map(id=>({id,status:'insufficient'})),questions:Array.from({length:10},(_,i)=>i===0?{question:'Can I use Ovation Cell Therapy on Brazilian Blowouts or Keratin-treated hair?',priority:'must',status:'partial',evidence:quote,issue:'Clarify specific instructions for these treatments.'}:i===1?{question:'How long should I wait after keratin treatment before using this?',priority:'should',status:'partial',evidence:quote,issue:'Clarify the recommended waiting time after treatment.'}:{question:`Other buyer question ${i}?`,priority:'should',status:'insufficient'})};
const report=await cloudflareBinding({run:async()=>({response:JSON.stringify(data)})})(source);
assert.equal(report.assessmentStatuses.questions[0].status,'insufficient','the captured consult guidance is not reported as missing');
assert.ok(!report.questions.some(x=>/Brazilian Blowouts/i.test(x.question)));
assert.equal(report.assessmentStatuses.questions[1].status,'partial','consultation does not establish an actual waiting time');
assert.ok(report.questions.some(x=>/How long/i.test(x.question)));
assert.equal(report.score,null,'consultation is not converted into a yes/no safety assertion or score');
