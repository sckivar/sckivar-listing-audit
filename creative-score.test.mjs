import assert from 'node:assert/strict';
import {creativeScoreDeduction} from './creative-score.mjs';

assert.equal(creativeScoreDeduction({}), 0, 'unknown creative fields do not lower the score');
assert.equal(creativeScoreDeduction({imageCount:3,imageCountComplete:false,videoCount:0,aPlus:null,brandStory:null}), 0, 'partial gallery and unscoped video observations do not prove absence');
assert.equal(creativeScoreDeduction({imageCount:3,imageCountComplete:true,aPlus:false,brandStory:false,videoCount:0,videoCountScope:'product_gallery'}), 13, 'confirmed missing creative elements have a bounded deduction');
assert.equal(creativeScoreDeduction({imageCount:7,imageCountComplete:true,aPlus:true,aPlusType:'basic',brandStory:true,videoCount:1,videoCountScope:'product_gallery'}), 2, 'confirmed Basic A+ has a smaller opportunity than missing A+');
assert.equal(creativeScoreDeduction({imageCount:7,imageCountComplete:true,aPlus:true,aPlusType:'premium',brandStory:true,videoCount:1,videoCountScope:'product_gallery'}), 0, 'existing Premium A+ and other present assets are not treated as defects');
assert.equal(creativeScoreDeduction({aPlus:null,aPlusType:'basic'}), 0, 'an unconfirmed A+ type does not lower the score');
assert.equal(creativeScoreDeduction({aPlus:false,aPlusType:'premium'}), 0, 'conflicting A+ observations are unknown, not a confirmed defect');
assert.equal(creativeScoreDeduction({aPlus:true,aPlusModulesComplete:true,aPlusModules:[{scope:'brand_story',kind:'premium_carousel'},{scope:'product_description',kind:'basic_text'}]}), 2, 'Brand Story carousel does not make product A+ Premium');
assert.equal(creativeScoreDeduction({aPlus:false,aPlusModules:[{scope:'product_description',kind:'premium_carousel'}]}), 0, 'conflicting A+ modules must not incur an absence deduction');
