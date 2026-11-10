import assert from 'node:assert/strict';
import './public/listing-readiness-assessment.js';
const assess=x=>globalThis.SckivarAssessment.assess({title:'Test product',marketplace:'US',...x});
const unknown=assess({});
for(const kind of ['brandStory','aPlus','video']) assert.equal(unknown.visual[kind],null,'unknown is not presented as missing');
const conflict=assess({aPlus:false,aPlusModules:[{scope:'product_description',kind:'premium_carousel'}]});
assert.equal(conflict.aPlusType,'unknown');assert.equal(conflict.visual.aPlus,null);assert.equal(conflict.aPlusEvidence,null);
// A partially captured Basic module is presence evidence, but not enough to
// assert the complete A+ experience is Basic (it might contain Premium too).
const partialBasicConflict=assess({aPlus:false,aPlusModulesComplete:false,aPlusModules:[{scope:'product_description',kind:'basic_image_text'}]});
assert.equal(partialBasicConflict.aPlusType,'unknown');assert.equal(partialBasicConflict.visual.aPlus,null);assert.equal(partialBasicConflict.aPlusEvidence,null);
const basic=assess({aPlus:true,aPlusModulesComplete:true,aPlusModules:[{scope:'product_description',kind:'basic_image_text'}]});
assert.equal(basic.aPlusType,'basic');assert.match(basic.visual.aPlus,/Premium A+/);
const premium=assess({aPlus:true,aPlusModules:[{scope:'product_description',kind:'premium_carousel'}]});
assert.equal(premium.aPlusType,'premium');assert.equal(premium.visual.aPlus,null,'Premium status alone does not establish a creative gap');
const absent=assess({aPlus:false,brandStory:false,videoCount:0,videoCountScope:'product_gallery'});assert.match(absent.visual.aPlus,/Adding A\+ Content/i);assert.match(absent.visual.brandStory,/missing/i);assert.match(absent.visual.video,/missing/i);
console.log('Unknown creative fields are suppressed and conflicting A+ data cannot be asserted missing.');
