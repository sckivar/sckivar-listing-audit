import assert from 'node:assert/strict';
import {safeCreativeEvidence} from './creative-provenance.mjs';

for (const listing of [
  {listingSource:'serpapi',aPlus:true},
  {aPlus:true},
  {listingSource:'serpapi',aPlus:true,creativeSupplement:{provider:'rainforest',status:'unavailable'}}
]) {
  assert.equal(safeCreativeEvidence(listing).aPlus,null,'ambiguous cached positive is not a confirmed A+ finding');
  assert.equal(listing.aPlus,true,'source snapshot remains untouched');
}
for (const listing of [
  {listingSource:'rainforest',aPlus:true},
  {listingSource:'brightdata',aPlus:true,aPlusType:'premium'},
  {asin:'B000000001',listingSource:'serpapi',aPlus:true,creativeSupplement:{provider:'rainforest',status:'completed',asinVerified:'B000000001',aPlus:true}}
]) assert.equal(safeCreativeEvidence(listing).aPlus,true,'verified provider finding remains usable');
assert.equal(safeCreativeEvidence({listingSource:'rainforest',aPlus:false}).aPlus,false,'confirmed absence remains absence');
for (const value of [true,false]) {
  const legacy={asin:'B000000001',listingSource:'serpapi',aPlus:value,brandStory:value,creativeSupplement:{provider:'rainforest',status:'completed',aPlus:value,brandStory:value}};
  const result=safeCreativeEvidence(legacy);
  assert.equal(result.aPlus,null,'legacy supplement without ASIN match proof cannot support an A+ claim');
  assert.equal(result.brandStory,null,'legacy supplement without ASIN match proof cannot support a Brand Story claim');
  const verified=safeCreativeEvidence({...legacy,creativeSupplement:{...legacy.creativeSupplement,asinVerified:legacy.asin}});
  assert.equal(verified.aPlus,value,'matched supplement preserves A+ evidence');
  assert.equal(verified.brandStory,value,'matched supplement preserves Brand Story evidence');
  const mismatch=safeCreativeEvidence({...legacy,creativeSupplement:{...legacy.creativeSupplement,asinVerified:'B000000002'}});
  assert.equal(mismatch.aPlus,null,'a different ASIN cannot establish A+ content');
  assert.equal(mismatch.brandStory,null,'a different ASIN cannot establish a Brand Story');
}
console.log('Cached A+ findings require source-specific positive evidence.');
