import assert from 'node:assert/strict';
import {retrieveListing} from './retrieve.mjs';
import {ANALYSIS_REVISION} from './report-compat.mjs';

const asin='B000000001';
const cached={asin,title:'Example product',bullets:['A useful product detail for shoppers.'],aPlus:null,
  analysis:{score:56,textScore:70,sourceTextComplete:false,analysisRulesVersion:3,
    analysisRevision:ANALYSIS_REVISION,scoreMethod:'preliminary-80-v1',
    scoreCoverage:{semantic:{assessed:8,applicable:10,unknown:2},questions:{assessed:5,applicable:10,unknown:5},semanticDistinctExcerpts:5,questionDistinctExcerpts:5},semantic:[{id:'timing',issue:'Clarify the relevant duration.'}],questions:[{question:'How long does it last?',issue:'Clarify the expected duration.'}]}};
let calls=0;
const store={cached:async()=>cached,reserve:async()=>{calls++;return true},beginJob:async()=>{calls++;return true},mergeCreative:async()=>{calls++}};
const adapters={rainforest:async()=>{calls++;throw Error('Unexpected paid lookup')}};
const request=new Request('https://audit.example.test/');
const result=await retrieveListing({request,asin,store,adapters,caps:{rainforest:10},ipSecret:'x'.repeat(40),enforceVisitorLimit:false});
assert.equal(result.source,'cache');assert.equal(result.data,cached);assert.equal(calls,0,'a complete cached report never spends a creative lookup');
console.log('Completed saved reports return without new listing-provider credits.');
