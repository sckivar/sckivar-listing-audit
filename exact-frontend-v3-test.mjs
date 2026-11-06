import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const js=await readFile(new URL('./public/listing-readiness-live.js',import.meta.url),'utf8');
const html=await readFile(new URL('./public/listing-readiness.html',import.meta.url),'utf8');
assert.match(html,/Overall Readiness · Sample/,'the saved Pneuma result remains visibly labeled as a sample');
assert.match(html,/Illustrative saved example\. No current listing analysis was run for this sample\./);
const render=async (version,id='B000000001',saved=false,overrides={})=>{
 class El { constructor(){this.dataset={};this.style={};this.children=[];this.classList={add(){},remove(){}};this.validity={valid:true};this.value='';this.textContent='';} appendChild(e){this.children.push(e)} insertBefore(e){const i=this.children.indexOf(e);if(i>=0)this.children.splice(i,1);this.children.unshift(e)} setAttribute(){} addEventListener(_,f){this.handler=f} querySelector(){return new El()} focus(){} after(e){this.rendered=e} remove(){} }
 const elements=Object.fromEntries(['run','asin','loading','message','report','first-name','lead-email','sample-creative-fallback'].map(id=>[id,new El()]));
 elements.asin.value=id;elements['first-name'].value='Test';elements['lead-email'].value='example@example.com';
 const coverage={semantic:{assessed:9,applicable:9,unknown:0},questions:{assessed:5,applicable:10,unknown:5},semanticDistinctExcerpts:9,questionDistinctExcerpts:5};
 const input={title:'Product',analysis:{score:68,textScore:85,analysisRulesVersion:version,analysisRevision:5,scoreMethod:'preliminary-80-v1',scoreCoverage:coverage,semantic:[{id:'timing',issue:'Clarify timing.'}],semanticTotal:1,questions:[{question:'How long?',priority:'must',issue:'Clarify duration.'}],questionsTotal:1,...overrides}};
 const reveals=[];
 const context={document:{getElementById:key=>elements[key]||null,createElement:()=>new El()},location:{protocol:'https:',href:'https://example.test/'},fetch:async(_,options)=>{assert.equal(options.headers['x-audit-report-version'],'rules-v4');return {status:200,ok:true,json:async()=>({source:saved?'saved_snapshot':'cache',data:{...input,partialSample:saved}})}},URL,Date,setTimeout,SckivarMotion:{wait:async()=>{},reveal:(section,score)=>reveals.push({section,score})},SckivarAssessment:{assess:()=>({policy:{showTitleWarning:false},aPlusType:'unknown',visual:{}})}};
 runInNewContext(js,context);await elements.run.handler({stopImmediatePropagation(){},preventDefault(){}});
 const allText=e=>[e.textContent,...e.children.flatMap(allText)];
 return {text:elements.report.rendered?allText(elements.report.rendered).join(' '):elements.message.textContent,reveals};
};
let view=await render(3);assert.match(view.text,/Your Listing Readiness Score/);assert.match(view.text,/5 of 10 applicable buyer questions/);assert.match(view.text,/Initial text assessment: up to 80 points; 20 points are reserved for the detailed audit/);assert.equal(view.reveals[0].score,68);
view=await render(2);assert.match(view.text,/could not be verified/);assert.equal(view.reveals.length,0,'stale-version score is not rendered');
view=await render(undefined,'B0F2PGZ7ZN',true);assert.equal(view.reveals[0].score,55,'sample rendering retains its existing path');
view=await render(3,'B0F2PGZ7ZN');assert.equal(view.reveals[0].score,68,'a fresh Pneuma assessment must not display the fixed sample score');assert.match(view.text,/Your Listing Readiness Score/);
view=await render(undefined,'B0F2PGZ7ZN');assert.match(view.text,/could not be verified/);assert.equal(view.reveals.length,0,'unverified live data must not fall through to sample');
view=await render(3,'B000000001',false,{score:54});assert.match(view.text,/could not be verified/);assert.equal(view.reveals.length,0,'a twice-scaled score must not render');
console.log('Exact frontend uses the new capability header, validates v3, and keeps sample rendering.');
