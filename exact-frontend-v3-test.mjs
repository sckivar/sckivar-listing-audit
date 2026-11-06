import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const js=await readFile(new URL('./public/listing-readiness-live.js',import.meta.url),'utf8');
const render=async (version,id='B000000001',saved=false,assessed=5)=>{
 class El { constructor(){this.dataset={};this.style={};this.children=[];this.classList={add(){},remove(){}};this.validity={valid:true};this.value='';this.textContent='';} appendChild(e){this.children.push(e)} insertBefore(e){const i=this.children.indexOf(e);if(i>=0)this.children.splice(i,1);this.children.unshift(e)} setAttribute(){} addEventListener(_,f){this.handler=f} querySelector(){return new El()} focus(){} after(e){this.rendered=e} remove(){} }
 const elements=Object.fromEntries(['run','asin','loading','message','report','first-name','lead-email','sample-creative-fallback'].map(id=>[id,new El()]));
 elements.asin.value=id;elements['first-name'].value='Test';elements['lead-email'].value='example@example.com';
 const coverage={semantic:{assessed:9,applicable:9,unknown:0},questions:{assessed,applicable:10,unknown:10-assessed},semanticDistinctExcerpts:9,questionDistinctExcerpts:assessed};
 const input={title:'Product',analysis:{score:85,analysisRulesVersion:version,scoreMethod:'scoped-v1',scoreCoverage:coverage,semantic:[],semanticTotal:0,questions:[],questionsTotal:0}};
 const reveals=[];
 const context={document:{getElementById:key=>elements[key]||null,createElement:()=>new El()},location:{protocol:'https:',href:'https://example.test/'},fetch:async(_,options)=>{assert.equal(options.headers['x-audit-report-version'],'rules-v3');return {status:200,ok:true,json:async()=>({source:saved?'saved_snapshot':'cache',data:{...input,partialSample:saved}})}},URL,Date,setTimeout,SckivarMotion:{wait:async()=>{},reveal:(section,score)=>reveals.push({section,score})},SckivarAssessment:{assess:()=>({policy:{showTitleWarning:false},aPlusType:'unknown',visual:{}})}};
 runInNewContext(js,context);await elements.run.handler({stopImmediatePropagation(){},preventDefault(){}});
 const allText=e=>[e.textContent,...e.children.flatMap(allText)];
 return {text:elements.report.rendered?allText(elements.report.rendered).join(' '):elements.message.textContent,reveals};
};
let view=await render(3);assert.match(view.text,/Your Listing Readiness Score/);assert.match(view.text,/5 of 10 applicable buyer questions/);assert.equal(view.reveals[0].score,85);
view=await render(3,'B000000001',false,8);assert.match(view.text,/assessment of the available listing text/,'score must not imply creative inputs contribute');
view=await render(2);assert.match(view.text,/could not be verified/);assert.equal(view.reveals.length,0,'stale-version score is not rendered');
view=await render(undefined,'B0F2PGZ7ZN',true);assert.equal(view.reveals[0].score,55,'sample rendering retains its existing path');
view=await render(3,'B0F2PGZ7ZN');assert.equal(view.reveals[0].score,85,'a fresh Pneuma assessment must not display the fixed sample score');assert.match(view.text,/Your Listing Readiness Score/);
view=await render(undefined,'B0F2PGZ7ZN');assert.match(view.text,/could not be verified/);assert.equal(view.reveals.length,0,'unverified live data must not fall through to sample');
console.log('Exact frontend uses the new capability header, validates v3, and keeps sample rendering.');
