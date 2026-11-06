import assert from 'node:assert/strict';
import './public/listing-readiness-assessment.js';
const check=x=>globalThis.SckivarAssessment.assess({title:'Example product',marketplace:'US',itemHighlights:x}).policy.highlight;
assert.equal(check({text:'unsupported provider shape'}),'Item Highlights not assessed');
assert.equal(check(null),'Item Highlights not assessed');
assert.equal(check('  '),'Item Highlights absent in supplied data');
assert.equal(check('Compact design'),'Item Highlights supplied');
console.log('Malformed and valid item highlight values handled.');
