import assert from 'node:assert/strict';
import {benefitTimeframeFinding} from './benefit-timeframe-finding.mjs';
const sem=()=>[{id:'timing',status:'evident'}];
const base={title:'Ovation Hair Cell Therapy Hair Growth & Scalp Treatment - Helps Reduce Breakage & Split Ends',bullets:['Use 2-3 times per week. Leave on for 3-5 minutes and rinse.'],description:'Place a quarter to half dollar size amount depending on hair length.'};
const finding=benefitTimeframeFinding(base,sem(),[]);
assert.equal(finding?.evidence,'Helps Reduce Breakage');
assert.match(finding.issue,/If this is not already stated elsewhere/);
assert.match(finding.issue,/using evidence you can support/);
assert.doesNotMatch(finding.issue,/guarantee|will reduce|within \d|medical/i);
for(const timeline of ['Notice results after 4 weeks.','After 8 weeks, users noticed visible improvement.','Visible improvement within 3-4 months.','Notice results in as little as four weeks.','Allow three to six weeks to see results.','See less breakage within a few weeks.'])
 assert.equal(benefitTimeframeFinding({...base,description:timeline},sem(),[]),null,`an outcome timeframe is already supplied: ${timeline}`);
assert.equal(benefitTimeframeFinding(base,sem(),[{status:'partial',question:'How long until results?',issue:'Clarify the expected results timeframe.'}]),null,'does not duplicate a buyer question');
assert.equal(benefitTimeframeFinding(base,[{id:'timing',status:'partial',issue:'Clarify the expected duration.'}],[]),null,'does not displace an existing timing issue');
assert.equal(benefitTimeframeFinding({...base,title:'A hair styling treatment without claims'},sem(),[]),null,'requires a specific captured benefit');
assert.equal(benefitTimeframeFinding({...base,title:'This hair product does not reduce breakage'},sem(),[]),null,'a negative claim is not a positive benefit');
assert.equal(benefitTimeframeFinding({...base,title:'This hair treatment is not proven to reduce breakage'},sem(),[]),null,'a lack of proof is not treated as a supported benefit claim');
assert.equal(benefitTimeframeFinding({...base,title:'Other shampoos help reduce breakage; this hair product is for styling'},sem(),[]),null,'a competitor claim is not attributed to the selected product');
