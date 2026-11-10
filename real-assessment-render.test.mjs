import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

// Exercise the real assessment and real report renderer together. All I/O is
// a local fake for one pre-existing listing; this test cannot call a provider.
const assessmentJs=await readFile(new URL('./public/listing-readiness-assessment.js',import.meta.url),'utf8');
const rendererJs=await readFile(new URL('./public/listing-readiness-live.js',import.meta.url),'utf8');
class Element {
  constructor(){this.dataset={};this.style={};this.children=[];this.attrs={};this.classList={add(){},remove(){}};this.validity={valid:true};this.value='';this.textContent='';}
  appendChild(child){this.children.push(child);return child}
  insertBefore(child,before){const i=this.children.indexOf(before);if(i>=0)this.children.splice(i,0,child);else this.children.unshift(child);return child}
  setAttribute(key,value){this.attrs[key]=value}
  addEventListener(_,handler){this.handler=handler}
  querySelector(){return new Element()}
  focus(){}
  after(element){this.rendered=element}
  remove(){}
}
const coverage={semantic:{assessed:10,applicable:10,unknown:0},questions:{assessed:9,applicable:10,unknown:1},semanticDistinctExcerpts:7,questionDistinctExcerpts:6};
const listing={
  asin:'B0FVJR4PDK',title:'HikeGoo Blister Prevention Cream for Hiking and Backpacking - Long-Lasting, Sweat-Resistant Cream - Prevents Chafing, Hot Spots, and Blisters on Feet',
  brand:'Foot Kinetics',bullets:['Perfect for hikers, backpackers, and explorers','Works in wet and dry conditions','Prevents blisters before they start','Single application lasts all day'],
  marketplace:'US',textComplete:false,historicalSnapshot:true,provenance:{capturedOn:'2026-11-06'},
  imageCount:3,imageCountComplete:false,aPlus:true,brandStory:false,videoCount:null,
  analysis:{score:68,textScore:85,analysisRulesVersion:3,analysisRevision:25,scoreMethod:'preliminary-80-v1',scoreCoverage:coverage,sourceTextComplete:false,
    semantic:[{id:'capability',evidence:'Single application lasts all day',issue:'Clarify whether reapplication is needed during prolonged wet hikes.'}],semanticTotal:1,
    questions:[{question:'How should the cream be applied before an activity?',priority:'must',evidence:'Prevents blisters before they start',issue:'Clarify the application technique using verified guidance.'}],questionsTotal:1}
};
async function render(input,{expectInvalid=false}={}){
  const elements=Object.fromEntries(['run','asin','loading','message','report','first-name','lead-email','sample-creative-fallback'].map(id=>[id,new Element()]));
  elements.asin.value=input.asin;elements['first-name'].value='Test';elements['lead-email'].value='example@example.com';
  const requests=[], reveals=[];
  const context={document:{getElementById:key=>elements[key]||null,createElement:()=>new Element()},location:{protocol:'https:',href:'https://example.test/listing-readiness'},URL,Date,setTimeout,
    fetch:async(url,options)=>{requests.push({url,options});return {status:200,ok:true,json:async()=>({source:'cache',data:input})}},
    SckivarMotion:{wait:async()=>{},reveal:(_section,score,maximum)=>reveals.push({score,maximum})}};
  runInNewContext(assessmentJs,context);assert.equal(typeof context.SckivarAssessment.assess,'function');
  runInNewContext(rendererJs,context);await elements.run.handler({stopImmediatePropagation(){},preventDefault(){}});
  const flatten=e=>[e.textContent,...e.children.flatMap(flatten)];
  if(expectInvalid){assert.equal(elements.report.rendered,undefined);assert.match(elements.message.textContent,/could not be verified/);return '';}
  assert.ok(elements.report.rendered,`report should render: ${elements.message.textContent}`);
  assert.equal(requests.length,1,'only the simulated audit route is requested');
  assert.match(requests[0].url,/^\/api\/listing-readiness\?asin=/);
  assert.deepEqual(reveals,[{score:input.analysis.score,maximum:100}]);
  return flatten(elements.report.rendered).join(' ');
}
let text=await render(listing);
for(const expected of ['Your Listing Readiness Score','COSMO-Inspired Semantic Mapping','Alexa and AI Shopping Question Coverage','Creative Opportunities','How should the cream be applied before an activity?','Brand Story Missing','Image Opportunity'])assert.ok(text.includes(expected),`missing expected report section or finding: ${expected}`);
assert.doesNotMatch(text,/Missing Images|A\+ Content Missing|Premium A\+ Opportunity|Listing Video Missing/,'incomplete image or video data and observed A+ cannot prove absence');
assert.ok(text.indexOf('Your Listing Readiness Score')<text.indexOf('COSMO-Inspired Semantic Mapping'));
assert.ok(text.indexOf('COSMO-Inspired Semantic Mapping')<text.indexOf('Alexa and AI Shopping Question Coverage'));
assert.ok(text.indexOf('Alexa and AI Shopping Question Coverage')<text.indexOf('Creative Opportunities'));
text=await render({...listing,imageCount:4,imageCountComplete:true,aPlus:false,brandStory:true,videoCount:0,videoCountScope:'product_gallery'});
assert.match(text,/Missing Images/);assert.match(text,/3 more images missing/);assert.match(text,/A\+ Content Missing/);assert.match(text,/Listing Video Missing/);assert.doesNotMatch(text,/Brand Story Missing/);
text=await render({...listing,imageCount:7,imageCountComplete:true,aPlus:true,aPlusType:'basic',brandStory:true,videoCount:1,videoCountScope:'product_gallery'});
assert.match(text,/Premium A\+ Opportunity/);assert.doesNotMatch(text,/Missing Images|Brand Story Missing|Listing Video Missing|A\+ Content Missing/);
text=await render({...listing,imageCount:7,imageCountComplete:true,aPlus:true,aPlusType:'premium',brandStory:true,videoCount:1,videoCountScope:'product_gallery'});
assert.doesNotMatch(text,/Premium A\+ Opportunity|Premium A\+ Improvement|A\+ Content Missing|Listing Video Missing/,'premium presence is not an assessment of its quality');
const revised={...listing,imageCount:4,imageCountComplete:true,aPlus:false,brandStory:true,videoCount:0,videoCountScope:'product_gallery',analysis:{...listing.analysis,analysisRevision:34,score:59,creativeDeduction:9,scoreMethod:'preliminary-listing-v2'}};
text=await render(revised);
assert.match(text,/59/);assert.match(text,/3 more images missing/);assert.match(text,/A\+ Content Missing/);assert.match(text,/Listing Video Missing/);
await render({...revised,analysis:{...revised.analysis,creativeDeduction:8}},{expectInvalid:true});
await render({...revised,imageCountComplete:false},{expectInvalid:true});
// Product headings retain the brand and concise product name without pulling
// in the advertising suffix; hyphenated words and measurements stay intact.
text=await render({...listing,brand:'Ovation Hair',title:'Ovation Hair Cell Therapy Hair Growth & Scalp Treatment for Men & Women - For All Hair Types, Helps Reduce Breakage & Split Ends - with Biotin'});
assert.ok(text.includes('Ovation Hair · Cell Therapy Hair Growth & Scalp Treatment'));assert.ok(!text.includes('Ovation Hair · Cell Therapy Hair Growth & Scalp Treatment for Men & Women'));
text=await render({...listing,brand:'Pneuma',title:'Pneuma Nasal Strips – Performance Competition Plus – Extra Strength Nose Strips for Breathing'});
assert.ok(text.includes('Pneuma · Nasal Strips – Performance Competition Plus'));assert.ok(!text.includes('Pneuma · Nasal Strips – Performance Competition Plus – Extra Strength'));
text=await render({...listing,brand:'Trail Co',title:'Trail Co Super-Hold Wrap 2-3 ft - 12 Pack for Hiking'});
assert.ok(text.includes('Trail Co · Super-Hold Wrap 2-3 ft'));assert.ok(!text.includes('Trail Co · Super-Hold Wrap 2-3 ft – 12 Pack'));
text=await render({...listing,brand:'',title:'Luminous Sleep Mask - Eye Mask for Travel'});assert.ok(text.includes('Luminous Sleep Mask'));assert.ok(!text.includes('Luminous Sleep Mask - Eye Mask for Travel'));
text=await render({...listing,brand:'',title:''});assert.ok(text.includes('Your Listing'));
console.log('Real assessment and renderer work together for cached evidence and creative edge cases; all I/O is simulated.');
