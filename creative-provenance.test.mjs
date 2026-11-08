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
  {listingSource:'serpapi',aPlus:true,creativeSupplement:{provider:'rainforest',status:'completed',aPlus:true}}
]) assert.equal(safeCreativeEvidence(listing).aPlus,true,'verified provider finding remains usable');
assert.equal(safeCreativeEvidence({listingSource:'rainforest',aPlus:false}).aPlus,false,'confirmed absence remains absence');
console.log('Cached A+ findings require source-specific positive evidence.');
