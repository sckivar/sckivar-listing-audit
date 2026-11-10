import test from 'node:test';
import assert from 'node:assert/strict';
import './public/listing-readiness-assessment.js';

const assess = input => globalThis.SckivarAssessment.assess(input).policy;

test('a long US title receives useful category-safe review wording', () => {
  for (const category of [undefined, 'media', 'non-media']) {
    const policy=assess({title:'A'.repeat(76),marketplace:'US',category});
    assert.equal(policy.showTitleWarning,true);
    assert.equal(policy.status,'Review title length');
    assert.match(policy.titleMessage,/76 characters/);
    assert.match(policy.titleMessage,/shortening/i);
    assert.match(policy.titleMessage,/requirements for your category/i);
    assert.doesNotMatch(policy.titleMessage,/(?:exceeds|violates|over).*(?:limit|policy)|75.character limit/i);
  }
});

test('verified category gets guidance without an unsupported policy violation claim', () => {
  const policy=assess({title:'A'.repeat(90),marketplace:'US',category:'non-media',categoryVerified:true});
  assert.equal(policy.showTitleWarning,true);
  assert.match(policy.titleMessage,/current title guidance for your category/i);
  assert.doesNotMatch(policy.titleMessage,/(?:exceeds|violates|over).*(?:limit|policy)|75.character limit/i);
});

test('short, empty and non-US titles do not show a long-title opportunity', () => {
  for (const input of [
    {title:'A'.repeat(75),marketplace:'US'},
    {title:'😀'.repeat(75),marketplace:'US'},
    {title:'',marketplace:'US'},
    {title:'A'.repeat(90),marketplace:'UK'}
  ]) {
    const policy=assess(input);
    assert.equal(policy.showTitleWarning,false);
    assert.equal(policy.titleMessage,null);
  }
});
