import assert from 'node:assert/strict';
import {AI_ORDER, firstAvailable} from './fallback.mjs';

const primary={score:62,textScore:78,semantic:[],questions:[{question:'How does it fit?',issue:'Clarify compatibility.',priority:'must'}],scoreCoverage:{semantic:{assessed:9,applicable:10,unknown:1},questions:{assessed:5,applicable:10,unknown:5},semanticDistinctExcerpts:5,questionDistinctExcerpts:5}};
const backup={score:null,semantic:[{id:'audience',issue:'Clarify who it fits.',evidence:'Specific listing excerpt'}],questions:[]};
const result=await firstAvailable(AI_ORDER,{gemini:async()=>primary,cloudflare:async()=>backup},{},async()=>true,{hedgeMs:100});
assert.equal(result.value.score,62);
assert.equal(result.value.scoreCoverage,primary.scoreCoverage,'score and its evidence remain from the primary assessment');
assert.equal(result.value.semantic.length,0,'backup suggestions are not mixed into a different scored assessment');
assert.equal(result.value.questions[0].question,'How does it fit?');
assert.equal(result.value.supplementalSuggestions,false);

const only=await firstAvailable(AI_ORDER,{gemini:async()=>primary},{},async()=>true,{hedgeMs:100});
assert.equal(only.value.semantic.length,0,'the backup does not invent a finding when none is supported');
assert.equal(only.value.supplementalSuggestions,false);

const partial={...primary,semantic:[{id:'function',issue:'Clarify mounting hardware.',evidence:'Wall mount hanger'}],questions:[{question:'What is the capacity?',issue:'Clarify the maximum load.',priority:'must'}]};
const extra={score:null,semantic:[
 {id:'function',issue:'Clarify mounting hardware.',evidence:'Wall mount hanger'},
 {id:'capability',issue:'Explain which headstock widths fit.',evidence:'Yoke pivots to cradle the headstock'},
 {id:'specification',issue:'Clarify the maximum load.',evidence:'Wall mount hanger'}
],questions:[]};
const mixed=await firstAvailable(AI_ORDER,{gemini:async()=>partial,cloudflare:async()=>extra},{},async()=>true,{hedgeMs:100});
assert.deepEqual(mixed.value.semantic.map(x=>x.id),['function'],'keep the findings tied to the scored assessment');
assert.equal(mixed.value.score,partial.score,'supplemental findings do not alter the primary score');
assert.equal(mixed.value.supplementalSuggestions,false);
