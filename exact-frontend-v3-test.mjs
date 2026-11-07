import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const js=await readFile(new URL('./public/listing-readiness-live.js',import.meta.url),'utf8');
const html=await readFile(new URL('./public/listing-readiness.html',import.meta.url),'utf8');
assert.match(html,/Overall Readiness · Sample/,'the saved Pneuma result remains visibly labeled as a sample');
assert.match(html,/Illustrative saved example\. No current listing analysis was run for this sample\./);
const render=async (version,id='B000000001',saved=false,overrides={},creative={},inputFields={})=>{
 class El { constructor(){this.dataset={};this.style={};this.children=[];this.attrs={};this.classList={add(){},remove(){}};this.validity={valid:true};this.value='';this.textContent='';} appendChild(e){this.children.push(e)} insertBefore(e){const i=this.children.indexOf(e);if(i>=0)this.children.splice(i,1);this.children.unshift(e)} setAttribute(k,v){this.attrs[k]=v} addEventListener(_,f){this.handler=f} querySelector(){return new El()} focus(){} after(e){this.rendered=e} remove(){} }
 const elements=Object.fromEntries(['run','asin','loading','message','report','first-name','lead-email','sample-creative-fallback'].map(id=>[id,new El()]));
 elements.asin.value=id;elements['first-name'].value='Test';elements['lead-email'].value='example@example.com';
 const coverage={semantic:{assessed:9,applicable:9,unknown:0},questions:{assessed:5,applicable:10,unknown:5},semanticDistinctExcerpts:9,questionDistinctExcerpts:5};
 const input={title:'Product',...inputFields,analysis:{score:68,textScore:85,analysisRulesVersion:version,analysisRevision:10,scoreMethod:'preliminary-80-v1',scoreCoverage:coverage,semantic:[{id:'timing',issue:'Clarify timing.'}],semanticTotal:1,questions:[{question:'How long?',priority:'must',issue:'Clarify duration.'}],questionsTotal:1,...overrides}};
 const reveals=[];
 const context={document:{getElementById:key=>elements[key]||null,createElement:()=>new El()},location:{protocol:'https:',href:'https://example.test/'},fetch:async(_,options)=>{assert.equal(options.headers['x-audit-report-version'],'rules-v6');return {status:200,ok:true,json:async()=>({source:saved?'saved_snapshot':'cache',data:{...input,partialSample:saved}})}},URL,Date,setTimeout,SckivarMotion:{wait:async()=>{},reveal:(section,score,maximum)=>reveals.push({section,score,maximum})},SckivarAssessment:{assess:()=>({policy:{showTitleWarning:false},aPlusType:'unknown',visual:creative})}};
 runInNewContext(js,context);await elements.run.handler({stopImmediatePropagation(){},preventDefault(){}});
 const allText=e=>[e.textContent,...e.children.flatMap(allText)];
 const find=(e,klass)=>e.className===klass?e:e.children.map(c=>find(c,klass)).find(Boolean);
 return {text:elements.report.rendered?allText(elements.report.rendered).join(' '):elements.message.textContent,reveals,gauge:elements.report.rendered&&find(elements.report.rendered,'gauge')};
};
let view=await render(3);assert.match(view.text,/Your Listing Readiness Score/);assert.match(view.text,/OUT OF 100/);assert.doesNotMatch(view.text,/OUT OF 80|Initial Text Score|Preliminary score based|applicable buyer questions/);assert.equal(view.reveals[0].score,68);assert.equal(view.reveals[0].maximum,100);assert.equal(view.gauge.attrs['aria-label'],'Sckivar readiness score: 68 out of 100');assert.match(view.gauge.style.background,/68%/,'initial ring represents 68/100');
view=await render(3,'B000000001',false,{supplementalSuggestions:true});assert.match(view.text,/additional opportunities are assessed separately/);
view=await render(3,'B000000001',false,{analysisRevision:7});assert.match(view.text,/could not be verified/);assert.equal(view.reveals.length,0,'old assessment revision is not rendered');
view=await render(2);assert.match(view.text,/could not be verified/);assert.equal(view.reveals.length,0,'stale-version score is not rendered');
view=await render(undefined,'B0F2PGZ7ZN',true);assert.equal(view.reveals[0].score,55,'sample rendering retains its existing path');
view=await render(3,'B0F2PGZ7ZN');assert.equal(view.reveals[0].score,68,'a fresh Pneuma assessment must not display the fixed sample score');assert.match(view.text,/Your Listing Readiness Score/);
view=await render(undefined,'B0F2PGZ7ZN');assert.match(view.text,/could not be verified/);assert.equal(view.reveals.length,0,'unverified live data must not fall through to sample');
view=await render(3,'B000000001',false,{score:54});assert.match(view.text,/could not be verified/);assert.equal(view.reveals.length,0,'a twice-scaled score must not render');
view=await render(3,'B000000001',false,{semantic:[],semanticTotal:0});assert.match(view.text,/No specific opportunities were identified/);assert.match(view.text,/Your Listing Readiness Score/);assert.equal(view.reveals[0].score,68);view=await render(3,'B000000001',false,{}, {aPlus:'Add A+ content to explain your product.'},{aPlus:false});assert.match(view.text,/A\+ Content Missing/);view=await render(3,'B000000001',false,{}, {aPlus:'Consider developing A+ content.'},{});assert.match(view.text,/A\+ Content Opportunity/);assert.doesNotMatch(view.text,/A\+ Content Missing/);console.log('Exact frontend uses the new capability header, validates v3, and keeps sample rendering.');
