import assert from 'node:assert/strict'; import './public/listing-readiness-assessment.js';
const assess=input=>globalThis.SckivarAssessment.assess({title:'HikeGoo foot cream',marketplace:'US',...input});
let a=assess({aPlus:true});assert.equal(a.aPlusType,'unknown');assert.equal(a.visual.aPlus,null,'A+ presence alone cannot establish an improvement');assert.equal(a.aPlusEvidence,null);
a=assess({aPlus:false});assert.match(a.visual.aPlus,/adding A\+ content/i);assert.doesNotMatch(a.visual.aPlus,/premium|basic/i);
a=assess({aPlus:null});assert.equal(a.visual.aPlus,null);
a=assess({aPlus:true,aPlusType:'basic'});assert.equal(a.aPlusType,'basic');assert.match(a.visual.aPlus,/upgrading Basic A\+ to Premium A\+/i);assert(a.aPlusEvidence);
a=assess({aPlus:true,aPlusType:'premium'});assert.equal(a.aPlusType,'premium');assert.equal(a.visual.aPlus,null,'Premium status alone does not establish a creative gap');assert.equal(a.aPlusEvidence,null);
a=assess({aPlus:false,aPlusType:'premium'});assert.equal(a.aPlusType,'unknown');assert.equal(a.visual.aPlus,null);assert.equal(a.aPlusEvidence,null);
console.log('A+ gaps require a verified absence or Basic-to-Premium opportunity.');
