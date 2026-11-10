(()=>{
 const button=document.getElementById('run'),asin=document.getElementById('asin'),loading=document.getElementById('loading'),msg=document.getElementById('message'),sample=document.getElementById('report');
 const add=(parent,tag,text,cls)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.textContent=text;parent.appendChild(e);return e};
 const validCoverage=c=>{if(!c||typeof c!=='object')return false;const group=(x,max,min)=>x&&Number.isInteger(x.assessed)&&Number.isInteger(x.applicable)&&Number.isInteger(x.unknown)&&x.assessed>=min&&x.assessed<=x.applicable&&x.applicable<=max&&x.unknown===x.applicable-x.assessed;const anchors=(n,assessed)=>Number.isInteger(n)&&n>=4&&n<=assessed;return Boolean(group(c.semantic,11,7)&&group(c.questions,10,4)&&anchors(c.semanticDistinctExcerpts,c.semantic.assessed)&&anchors(c.questionDistinctExcerpts,c.questions.assessed)&&(c.semantic.assessed>=8||(c.semanticDistinctExcerpts>=5&&c.questionDistinctExcerpts>=5))&&(c.questions.assessed>=5||(c.semantic.assessed>=9&&c.semanticDistinctExcerpts>=6)))};
 const listingHeading=input=>{
  const clean=x=>typeof x==='string'?x.replace(/\s+/gu,' ').trim():'';
  const brand=clean(input?.brand),title=clean(input?.title);
  let product=title;
  if(brand&&title.slice(0,brand.length).toLocaleLowerCase()===brand.toLocaleLowerCase()){
   const rest=title.slice(brand.length);
   if(!rest||!/[\p{L}\p{N}]/u.test(rest[0]))product=rest.replace(/^[\s:|–—\-·®™]+/u,'');
  }
  // Listing titles often append benefits and keywords after a spaced dash or
  // pipe. Preserve hyphens and dashes inside words, numbers, and measurements.
  const parts=product.split(/\s+(?:[-–—]|\|)\s+/u).map(clean).filter(Boolean);
  if(parts.length>1){
   product=parts[0];
   // A short category followed by a short named line often needs both to
   // identify the product; do not append quantities or marketing phrases.
   const next=parts[1],firstWords=product.split(/\s+/u).length,nextWords=next.split(/\s+/u).length;
   if(firstWords<=2&&nextWords>=2&&nextWords<=4&&!/\d/u.test(next)&&!/\b(?:extra|strength|for|with|without|pack|set|value|bulk|free|new|best|sale|limited)\b/iu.test(next)&&product.length+next.length<=55)product+=' – '+next;
  }
  product=product.replace(/\s+for\s+(?:men|women)(?:\s*(?:&|and)\s*(?:men|women))?\s*$/iu,'').trim();
  const chars=Array.from(product);if(chars.length>65){const prefix=chars.slice(0,65).join('');const space=prefix.lastIndexOf(' ');product=(space>=35?prefix.slice(0,space):prefix).trimEnd()+'…';}
  return brand&&product?brand+' · '+product:brand||product||'Your Listing';
 };
 const bindReport=(section,id,email)=>{section.dataset.auditAsin=id;section.dataset.auditEmail=email.trim().toLowerCase()};
 button.addEventListener('click',async event=>{
  const id=asin.value.trim().toUpperCase();
  event.stopImmediatePropagation(); event.preventDefault();sample.hidden=true;
  let previous=document.getElementById('live-report');if(previous)previous.remove();
  if(!/^[A-Z0-9]{10}$/.test(id)){msg.textContent='Enter a valid 10-character ASIN.';return}
  const first=document.getElementById('first-name'),email=document.getElementById('lead-email');
  if(!first.value.trim()||!email.validity.valid){msg.textContent='Please enter your first name and a valid email address.';(!first.value.trim()?first:email).focus();return}
  const requestEmail=email.value.trim();
  if(location.protocol==='file:'){msg.textContent='Live listing retrieval is unavailable in this local preview.';return}
  button.disabled=true;loading.classList.remove('hidden');loading.querySelector('.muted').textContent='Retrieving your listing…';msg.textContent='';const started=Date.now();
  try{
   let result;
   for(let attempt=0;attempt<24;attempt++){
    const response=await fetch('/api/listing-readiness?asin='+encodeURIComponent(id),{cache:'no-store',headers:{'x-audit-email':requestEmail,'x-audit-invite':new URL(location.href).searchParams.get('invite')||'','x-audit-report-version':'rules-v6'}});
    result=await response.json();
    if(response.status!==202){if(!response.ok)throw new Error(result.error||'Listing data is unavailable.');break}
    loading.querySelector('.muted').textContent='Your listing is still being retrieved. We will continue with the same request.';
    result=null;
    await new Promise(resolve=>setTimeout(resolve,5000));
   }
   if(!result)throw new Error('Your listing is still being prepared. Please try again shortly.');
   if(id==='B0F2PGZ7ZN' && result.source==='saved_snapshot' && result.data?.partialSample===true){const input=result.data||{};const assessment=SckivarAssessment.assess(input);document.getElementById('sample-creative-fallback').textContent='Discuss your creative content in a free detailed audit.';document.getElementById('sample-creative-fallback').hidden=false;sample.insertBefore(sample.querySelector('.readiness'),sample.querySelector('.panel'));bindReport(sample,id,requestEmail);await SckivarMotion.wait(started);loading.classList.add('hidden');SckivarMotion.reveal(sample,55);return;}
   const input=result.data;const assessment=SckivarAssessment.assess(input);const section=document.createElement('section');section.id='live-report';bindReport(section,id,requestEmail);
   const header=add(section,'div','','panel');add(header,'p','US listing · '+id,'tag');add(header,'h2',listingHeading(input));add(header,'p',input.historicalSnapshot?'This assessment uses a saved listing snapshot from '+(input.provenance?.capturedOn||'an earlier date')+'. Listing details may have changed.':'Your report uses the listing information available for this US marketplace request.');
   if(assessment.policy.showTitleWarning){const box=add(section,'div','','panel');add(box,'p','Listing Format · US','tag');const warning=add(box,'div','','warning-line');add(warning,'h2','Review the Title');add(warning,'span','Opportunity','warning-chip attention');add(box,'p',assessment.policy.titleMessage||`Your title has ${assessment.policy.titleLength} characters. Consider shortening it so shoppers can understand the product at a glance. Check Amazon’s title requirements for your category before making changes.`);const link=add(box,'a','Amazon Title Guidance','source-link');link.href='https://sellercentral.amazon.com/seller-forums/discussions/t/145b6d0f-999c-4555-896c-c694bda2e470';}
   const score=input.analysis&&input.analysis.score;
   const provisional=input.analysis?.provisional===true&&score===null;
   const commonValid=input.analysis?.analysisRulesVersion===3&&[9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39].includes(input.analysis?.analysisRevision)&&Array.isArray(input.analysis?.semantic)&&Array.isArray(input.analysis?.questions);
   // Apply the same deductions only to confirmed creative gaps that are
   // actually displayed; unknown image/video/A+ data cannot lower a score.
   let creativeDeduction=0;
   if(assessment.visual.images&&input.imageCountComplete===true&&Number.isInteger(input.imageCount)&&input.imageCount>=0&&input.imageCount<7)creativeDeduction+=7-input.imageCount;
   if(assessment.visual.aPlus)creativeDeduction+=input.aPlus===false?4:input.aPlus===true&&assessment.aPlusType==='basic'?2:0;
   if(assessment.visual.brandStory&&input.brandStory===false)creativeDeduction+=3;
   if(assessment.visual.video&&input.videoCountScope==='product_gallery'&&input.videoCount===0)creativeDeduction+=2;
   const baseScore=Number.isInteger(input.analysis?.textScore)?Math.round(input.analysis.textScore*0.8):null;
   const legacy=input.analysis?.analysisRevision<34;
   const scoreMatches=legacy||creativeDeduction===0?input.analysis?.scoreMethod==='preliminary-80-v1'&&score===baseScore:input.analysis?.scoreMethod==='preliminary-listing-v2'&&input.analysis?.creativeDeduction===creativeDeduction&&score===Math.max(0,baseScore-creativeDeduction);
   const scoredValid=Number.isInteger(score)&&score>=0&&score<=80&&Number.isInteger(input.analysis?.textScore)&&scoreMatches&&validCoverage(input.analysis.scoreCoverage);
   if(!commonValid||(!scoredValid&&!(provisional&&input.analysis.semantic.length+input.analysis.questions.length>0)))throw new Error('The report could not be verified. Please try again later.');
   if(provisional){const box=add(section,'div','','panel readiness');section.insertBefore(box,header.nextSibling);add(box,'p','Preliminary Listing Review','tag');add(box,'h2','Score Unavailable');add(box,'p','These opportunities are based on the listing information available. More information is needed to calculate a reliable score.','muted');}
   if(Number.isInteger(score)&&score>=0&&score<=80){const box=add(section,'div','','panel readiness');section.insertBefore(box,header.nextSibling);const gauge=add(box,'div','','gauge');gauge.setAttribute('role','img');gauge.setAttribute('aria-label',`Sckivar readiness score: ${score} out of 100`);gauge.style.background=`conic-gradient(#d34bff 0 ${score}%,#39313e ${score}% 100%)`;const inner=add(gauge,'div','','gauge-inner');add(inner,'div',String(score),'gauge-value');add(inner,'div','OUT OF 100','gauge-caption');const text=add(box,'div','');add(text,'p','Overall Readiness','tag');add(text,'h2','Your Listing Readiness Score');if(input.analysis.scoreCoverage.questions.assessed===4)add(text,'p','Based on available listing information and four assessed buyer questions.','muted');else if(input.analysis.sourceTextComplete!==true)add(text,'p','Based on the listing information available.','muted');if(input.analysis.supplementalSuggestions)add(text,'p','Your score reflects the primary text assessment; additional opportunities are assessed separately.','muted');}
   const issueGroup=(tag,title,entries,total,kind)=>{entries=entries.slice(0,3);const box=add(section,'div','','panel');add(box,'p',tag,'tag');add(box,'h2',title);if(!entries.length)add(box,'p','No specific opportunities were identified in the available listing content.');for(const f of entries){const item=add(box,'div','','item');add(item,'strong',f.name);add(item,'span',f.priority||'Opportunity','warning-chip attention');if(f.evidence)add(item,'p','From your listing: “'+f.evidence+'”');add(item,'p',f.next)}const call=add(box,'div','','report-action');const remaining=Math.max(0,total-entries.length);const message=remaining>0?`See ${remaining} more ${kind} ${remaining===1?'opportunity':'opportunities'} in your detailed audit.`:'Explore your listing with our team in a free detailed audit.';add(call,'p',message);const a=add(call,'a','Get Your Free Detailed Audit','btn');a.href='#';a.setAttribute('data-detailed-audit','')};
   const labels={function:'Product function',audience:'Intended audience',situation:'Use situations',product_type:'Product type',problem:'Problem addressed',capability:'Product capability',location:'Use location',timing:'Timing',complementary:'Complementary products',specification:'Specifications',differentiation:'Differentiation'};
   const ai=input.analysis;
   const semantic=ai&&Array.isArray(ai.semantic)?ai.semantic.map(f=>({name:labels[f.id]||'Listing context',evidence:f.evidence,next:f.issue})):assessment.report.semantic;
   const questions=ai&&Array.isArray(ai.questions)?ai.questions.map(f=>({name:f.question,priority:f.priority==='must'?'Must answer':'Should answer',evidence:f.evidence,next:f.issue})):assessment.report.questions;
   issueGroup('01 · COSMO-Inspired Semantic Mapping','How Your Listing Connects With Buyer Intent',semantic,ai?ai.semanticTotal:assessment.report.semanticTotal,'semantic');issueGroup('02 · Alexa and AI Shopping Question Coverage','Questions Shoppers May Ask',questions,ai?ai.questionsTotal:assessment.report.questionsTotal,'buyer-question');
   const opportunities=Object.values(assessment.visual).filter(Boolean);{const box=add(section,'div','','panel');add(box,'p','03 · Creative Opportunities','tag');add(box,'h2','Make Every Image Work Harder');if(!opportunities.length){const call=add(box,'div','','report-action');add(call,'p','Discuss your creative content in a free detailed audit.');const a=add(call,'a','Get Your Free Detailed Audit','btn');a.href='#';a.setAttribute('data-detailed-audit','')}Object.entries(assessment.visual).filter(([,text])=>Boolean(text)).forEach(([kind,text])=>{const item=add(box,'div','','item');const missing=(kind==='images'&&input.imageCountComplete===true)||(kind==='brandStory'&&input.brandStory===false)||(kind==='aPlus'&&input.aPlus===false)||(kind==='video'&&input.videoCountScope==='product_gallery'&&input.videoCount===0);const titles={images:missing?'Missing Images':'Image Opportunity',brandStory:missing?'Brand Story Missing':'Brand Story Opportunity',aPlus:input.aPlus===false?'A+ Content Missing':assessment.aPlusType==='premium'?'Premium A+ Improvement':assessment.aPlusType==='basic'?'Premium A+ Opportunity':'A+ Content Opportunity',video:missing?'Listing Video Missing':'Listing Video Opportunity'};add(item,'strong',titles[kind]);add(item,'span',missing?'Missing':assessment.aPlusType==='premium'&&kind==='aPlus'?'Improvement':'Opportunity','warning-chip '+(missing?'urgent':'attention'));add(item,'p',text)});for(const evidence of [assessment.aPlusEvidence,assessment.videoEvidence])if(evidence){const p=add(box,'p',evidence.text,'muted');const a=add(p,'a',' Source');a.href=evidence.url;}}
   const cta=add(section,'div','','panel');add(cta,'h2','Sckivar PDP System');add(cta,'h3','Could Your Listing Be Costing You Sales?');add(cta,'p','Uncover questions and content gaps that could stop shoppers from choosing your product. Get a plan built around your listing.');const link=add(cta,'a','Get a Free Detailed Audit','btn');link.href='#';link.setAttribute('data-detailed-audit','');await SckivarMotion.wait(started);loading.classList.add('hidden');sample.after(section);SckivarMotion.reveal(section,Number.isInteger(score)?score:null,100);
  }catch(e){await SckivarMotion.wait(started);msg.textContent=e.message||'The report could not be loaded.'}finally{loading.classList.add('hidden');button.disabled=false}
 },true)
})();
