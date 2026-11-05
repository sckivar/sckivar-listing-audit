(()=>{
 const button=document.getElementById('run'),asin=document.getElementById('asin'),loading=document.getElementById('loading'),msg=document.getElementById('message'),sample=document.getElementById('report');
 const add=(parent,tag,text,cls)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.textContent=text;parent.appendChild(e);return e};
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
    const response=await fetch('/api/listing-readiness?asin='+encodeURIComponent(id),{cache:'no-store',headers:{'x-audit-email':requestEmail,'x-audit-invite':new URL(location.href).searchParams.get('invite')||''}});
    result=await response.json();
    if(response.status!==202){if(!response.ok)throw new Error(result.error||'Listing data is unavailable.');break}
    loading.querySelector('.muted').textContent='Your listing is still being retrieved. We will continue with the same request.';
    result=null;
    await new Promise(resolve=>setTimeout(resolve,5000));
   }
   if(!result)throw new Error('Your listing is still being prepared. Please try again shortly.');
   if(id==='B0F2PGZ7ZN'){const input=result.data||{};const assessment=SckivarAssessment.assess(input);document.getElementById('sample-creative-fallback').hidden=!(input.imageCount==null && input.brandStory==null && input.aPlus==null && assessment.aPlusType==='unknown');bindReport(sample,id,requestEmail);await SckivarMotion.wait(started);loading.classList.add('hidden');SckivarMotion.reveal(sample,55);return;}
   const input=result.data;const assessment=SckivarAssessment.assess(input);const section=document.createElement('section');section.id='live-report';bindReport(section,id,requestEmail);
   const header=add(section,'div','','panel');add(header,'p','US listing · '+id,'tag');add(header,'h2',input.title||'Your listing');add(header,'p','Your report uses the listing information available for this US marketplace request.');
   if(assessment.policy.showTitleWarning){const box=add(section,'div','','panel');add(box,'p','Listing Format · US','tag');const warning=add(box,'div','','warning-line');add(warning,'h2','Review the Title');add(warning,'span','Action Needed','warning-chip urgent');add(box,'p',`The title has ${assessment.policy.titleLength} characters. Amazon's US guidance limits titles in non-media categories to 75 characters, including spaces.`);const link=add(box,'a','Amazon Title Guidance','source-link');link.href='https://sellercentral.amazon.com/seller-forums/discussions/t/145b6d0f-999c-4555-896c-c694bda2e470';}
   const score=input.analysis&&input.analysis.score;
   if(Number.isInteger(score)&&score>=0&&score<=100){const box=add(section,'div','','panel readiness');const gauge=add(box,'div','','gauge');gauge.setAttribute('role','img');gauge.setAttribute('aria-label',`Sckivar readiness score: ${score} out of 100`);gauge.style.background=`conic-gradient(#d34bff 0 ${score}%,#39313e ${score}% 100%)`;const inner=add(gauge,'div','','gauge-inner');add(inner,'div',String(score),'gauge-value');add(inner,'div','OUT OF 100','gauge-caption');const text=add(box,'div','');add(text,'p','Overall Readiness','tag');add(text,'h2','Your Listing Readiness Score');add(text,'p','A Sckivar assessment based on the listing information available for this review.');}
   const issueGroup=(tag,title,entries,total,kind)=>{const box=add(section,'div','','panel');add(box,'p',tag,'tag');add(box,'h2',title);for(const f of entries){const item=add(box,'div','','item');add(item,'strong',f.name);add(item,'span',f.priority||'Opportunity','warning-chip attention');if(f.evidence)add(item,'p','From your listing: “'+f.evidence+'”');add(item,'p',f.next)}const call=add(box,'div','','report-action');const remaining=Math.max(0,total-entries.length);const message=remaining>0?`See ${remaining} more ${kind} ${remaining===1?'opportunity':'opportunities'} in your detailed audit.`:'Explore your listing with our team in a free detailed audit.';add(call,'p',message);const a=add(call,'a','Get Your Free Detailed Audit','btn');a.href='#';a.setAttribute('data-detailed-audit','')};
   const labels={function:'Product function',audience:'Intended audience',situation:'Use situations',product_type:'Product type',problem:'Problem addressed',capability:'Product capability',location:'Use location',timing:'Timing',complementary:'Complementary products',specification:'Specifications',differentiation:'Differentiation'};
   const ai=input.analysis;
   const semantic=ai&&Array.isArray(ai.semantic)?ai.semantic.map(f=>({name:labels[f.id]||'Listing context',evidence:f.evidence,next:f.issue})):assessment.report.semantic;
   const questions=ai&&Array.isArray(ai.questions)?ai.questions.map(f=>({name:f.question,priority:f.priority==='must'?'Must answer':'Should answer',evidence:f.evidence,next:f.issue})):assessment.report.questions;
   issueGroup('01 · COSMO-Inspired Semantic Mapping','How Your Listing Connects With Buyer Intent',semantic,ai?ai.semanticTotal:assessment.report.semanticTotal,'semantic');issueGroup('02 · Alexa and AI Shopping Question Coverage','Questions Shoppers May Ask',questions,ai?ai.questionsTotal:assessment.report.questionsTotal,'buyer-question');
   const opportunities=Object.values(assessment.visual).filter(Boolean);const creativeUnavailable=input.imageCount==null && input.brandStory==null && input.aPlus==null && assessment.aPlusType==='unknown';{const box=add(section,'div','','panel');add(box,'p','03 · Creative Opportunities','tag');add(box,'h2','Make Every Image Work Harder');if(creativeUnavailable)add(box,'p','Explore opportunities to strengthen your listing images, Premium A+ Content and Brand Story in your free detailed audit.');opportunities.forEach(x=>add(box,'p',x));for(const evidence of [assessment.aPlusEvidence,assessment.videoEvidence])if(evidence){const p=add(box,'p',evidence.text,'muted');const a=add(p,'a',' Source');a.href=evidence.url;}}
   const cta=add(section,'div','','panel');add(cta,'h2','Sckivar PDP System');add(cta,'h3','Could Your Listing Be Costing You Sales?');add(cta,'p','Uncover questions and content gaps that could stop shoppers from choosing your product. Get a plan built around your listing.');const link=add(cta,'a','Get a Free Detailed Audit','btn');link.href='#';link.setAttribute('data-detailed-audit','');add(section,'small','This preliminary assessment covers only the available listing fields. It is not an Amazon score.');await SckivarMotion.wait(started);loading.classList.add('hidden');sample.after(section);SckivarMotion.reveal(section,Number.isInteger(score)?score:null);
  }catch(e){await SckivarMotion.wait(started);msg.textContent=e.message||'The report could not be loaded.'}finally{loading.classList.add('hidden');button.disabled=false}
 },true)
})();
