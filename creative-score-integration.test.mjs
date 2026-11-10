import assert from 'node:assert/strict';
import {cloudflareBinding} from './analysis-providers.mjs';
import {hasUsableReport,compatibleReport} from './report-compat.mjs';
import {safeCreativeEvidence} from './creative-provenance.mjs';
import {facts} from './test-distinct-facts.mjs';

const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const questions=['What helps preserve drink temperature?','How does the lid close?','Where does the bottle fit?','What helps carry the bottle?','Can ice cubes fit inside?'];
const output={
  semantic:ids.map((id,i)=>({id,status:i===10?'partial':'evident',evidence:facts[i],...(i===10?{issue:'Clarify how the reusable bottle fits shoppers’ daily routines.'}:{})})),
  questions:Array.from({length:10},(_,i)=>i<5?{question:questions[i],priority:'must',status:'evident',evidence:facts[i]}:{question:`Additional shopper question ${i}?`,priority:'should',status:'insufficient'})
};
const binding={run:async()=>({response:JSON.stringify(output)})};
const assess=cloudflareBinding(binding);
const base={asin:'B012345678',title:'Reusable insulated bottle',bullets:facts,textComplete:false,listingSource:'rainforest'};
const textOnly=await assess(base);
assert.ok(Number.isInteger(textOnly.score));
assert.equal(textOnly.scoreMethod,'preliminary-80-v1');
assert.ok(hasUsableReport({...base,analysis:textOnly}));

const missing={...base,imageCount:4,imageCountComplete:true,aPlus:false,brandStory:false,videoCount:0,videoCountScope:'product_gallery'};
const scored=await assess(missing);
assert.equal(scored.creativeDeduction,undefined);
assert.equal(scored.scoreMethod,'preliminary-80-v1');
assert.equal(scored.score,textOnly.score,'hidden creative findings do not affect the displayed score');
assert.ok(hasUsableReport({...missing,analysis:scored}));
const cachedLegacy={...scored,score:Math.max(0,textOnly.score-12),creativeDeduction:12,scoreMethod:'preliminary-listing-v2'};
assert.ok(hasUsableReport({...missing,analysis:cachedLegacy}),'validated creative-weighted cached assessment remains reusable');
assert.ok(!hasUsableReport({...missing,analysis:{...cachedLegacy,creativeDeduction:4}}),'a manipulated legacy deduction is rejected');
const converted=compatibleReport({...missing,analysis:cachedLegacy},'rules-v7');
assert.equal(converted.ok,true);assert.equal(converted.data.analysis.score,textOnly.score);assert.equal(converted.data.analysis.creativeDeduction,undefined);
assert.equal(compatibleReport({...missing,analysis:cachedLegacy},'rules-v6').status,409,'stale client must refresh');
const unverified=safeCreativeEvidence({...base,listingSource:'serpapi',aPlus:false,brandStory:false,imageCount:4,imageCountComplete:false,videoCount:0});
const unverifiedScore=await assess(unverified);
assert.equal(unverifiedScore.score,textOnly.score,'unverified creative fields cannot lower the score');
assert.equal(unverifiedScore.scoreMethod,'preliminary-80-v1');
assert.ok(hasUsableReport({...unverified,analysis:unverifiedScore}));
const legacy={...base,listingSource:undefined,aPlus:false,brandStory:false};
const legacyScore=await assess(legacy);
assert.equal(legacyScore.score,textOnly.score,'legacy snapshots with no creative provenance do not incur a deduction');
assert.ok(hasUsableReport({...legacy,analysis:legacyScore}));

const incomplete={...output,semantic:output.semantic.map(s=>({...s,status:'insufficient'}))};
const noTextScore=await cloudflareBinding({run:async()=>({response:JSON.stringify(incomplete)})})(missing);
assert.equal(noTextScore.score,null,'known creative gaps do not manufacture a score when text evidence is insufficient');
