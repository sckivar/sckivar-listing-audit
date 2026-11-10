import assert from 'node:assert/strict';
import {scopedScore} from './scoped-score.mjs';
import {validCoverage,hasUsableReport,ANALYSIS_REVISION} from './report-compat.mjs';
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const facts=['Retinol alternative cream with patented banana sap','Hyaluronic acid hydrates and plumps the look of skin','Fragrance free and designed for sensitive and mature skin','Layers well under SPF or makeup','Vegan and cruelty free from a veteran-founded brand'];
const semantic=ids.map((id,i)=>({id,status:i===6?'insufficient':i===7?'partial':'evident',evidence:facts[i%facts.length]}));
const questions=Array.from({length:10},(_,i)=>({question:['Can the cream be used around the eyes?','Which skin types can use the cream?','Does it layer under sunscreen?','Does it layer under makeup?','Is it vegan?','Is it cruelty free?','What is its shelf life?','How long before results?','What is the ingredient concentration?','What is the return policy?'][i],priority:'should',status:i>=6?'insufficient':i<2?'partial':'evident',evidence:facts[2+Math.floor(i/2)%3]}));
const result=scopedScore({semantic,questions,sourceFields:facts});
assert.equal(result.basis.semantic.assessed,10);
assert.equal(result.basis.questions.assessed,6);
assert.equal(result.basis.questionDistinctExcerpts,3);
assert.ok(Number.isInteger(result.score),'rich source evidence should yield a score');
assert.equal(validCoverage(result.basis),true,'report validator and scorer agree');
for(const bad of [
 {...result.basis,questionDistinctExcerpts:2},
 {...result.basis,semantic:{assessed:4,applicable:11,unknown:7}},
 {...result.basis,questions:{assessed:4,applicable:10,unknown:6}},
 {...result.basis,semanticDistinctExcerpts:2}
]) assert.equal(validCoverage(bad),false,'coverage needs a majority of applicable checks and independent anchors');
assert.equal(validCoverage({semantic:{assessed:7,applicable:11,unknown:4},questions:{assessed:7,applicable:10,unknown:3},semanticDistinctExcerpts:4,questionDistinctExcerpts:7}),true,'seed-listing coverage is sufficient without product-specific exceptions');
assert.equal(validCoverage({semantic:{assessed:5,applicable:11,unknown:6},questions:{assessed:5,applicable:10,unknown:5},semanticDistinctExcerpts:3,questionDistinctExcerpts:4}),true,'shorter listings can score their supported checks without treating unknowns as defects');
const duplicate=questions.map(q=>({...q,evidence:facts[2]}));
assert.equal(scopedScore({semantic,questions:duplicate,sourceFields:facts}).score,null,'one repeated excerpt cannot create coverage');
const analysis={semantic:[{id:'timing',status:'partial',evidence:facts[2],issue:'Clarify the duration of wear supported by product testing.'}],questions:[{...questions[0],issue:'Clarify the intended application area in product instructions.'}],assessmentStatuses:{semantic:Object.fromEntries(semantic.map(x=>[x.id,x.status])),questions:questions.map(({question,status})=>({question,status}))},analysisRulesVersion:3,analysisRevision:ANALYSIS_REVISION,textScore:result.score,score:Math.round(result.score*.8),scoreCoverage:result.basis,scoreMethod:'preliminary-80-v1',sourceTextComplete:false};
const data={asin:'B0FFNT55FX',title:facts.join('. '),analysis};
assert.equal(hasUsableReport(data),true,'existing valid numeric scores need no reanalysis');
assert.ok(analysis.score<=80);
const provisional={...data,analysis:{...analysis,score:null}};
assert.equal(hasUsableReport(provisional),false,'old unscored cache must be reanalysed');
assert.equal(hasUsableReport({...provisional,analysis:{...provisional.analysis,scorePolicyRevision:3}}),true,'a fresh limited assessment is cached rather than retried indefinitely');
console.log('Strong three-anchor evidence scores; sparse/repeated evidence rejected; old score cache preserved.');
