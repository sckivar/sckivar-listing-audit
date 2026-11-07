// Loaded only once the request endpoint and privacy notice are enabled.
// A token survives retry attempts for the same submission, preventing doubles.
export function installDetailedAuditButton({document, fetcher=fetch, makeId=()=>crypto.randomUUID(), onSuccess=()=>showAuditConfirmation(document), onError, getInvite=()=>new URL(document.location.href).searchParams.get('invite')}) {
 let pending=false, submission=null;
 document.addEventListener('click', async event=>{
  const button=event.target.closest('[data-detailed-audit]');
  if(!button)return;
  event.preventDefault(); if(pending)return;
  const firstName=document.getElementById('first-name')?.value.trim();
  const email=document.getElementById('lead-email')?.value.trim();
  const asin=document.getElementById('asin')?.value.trim().toUpperCase();
  if(!firstName||!email||!document.getElementById('lead-email').validity.valid||!/^[A-Z0-9]{10}$/.test(asin)){onError('Please check your name, email and ASIN.');return;}
  const report=button.closest('[data-audit-asin][data-audit-email]');
  if(!report || report.hidden || report.dataset.auditAsin!==asin || report.dataset.auditEmail!==email.toLowerCase()) {onError('Please check your listing score again before requesting your detailed audit.');return;}
  const invite=getInvite();
  if(!invite){onError('Please use the link from your Sckivar email.');return;}
  const identity=JSON.stringify([firstName,email.toLowerCase(),asin,invite]);
  if(!submission||submission.identity!==identity)submission={identity,eventId:makeId()};
  if(submission.confirmed){onSuccess();return;}
  pending=true;button.setAttribute('aria-busy','true');
  try {
   const response=await fetcher('/api/detailed-audit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({firstName,email,asin,invite,eventId:submission.eventId})});
   const result=await response.json();if(!response.ok||result.accepted!==true)throw Error('Request not saved');
   submission.confirmed=true;
   onSuccess();
  } catch {onError('We could not send your request. Please try again.');}
  finally {pending=false;button.removeAttribute('aria-busy');}
 });
}

export function showAuditConfirmation(document) {
 let dialog=document.getElementById('audit-confirmation');
 if(!dialog){
  dialog=document.createElement('dialog');dialog.id='audit-confirmation';dialog.className='audit-confirmation';dialog.setAttribute('aria-labelledby','audit-confirmation-title');
  Object.assign(dialog.style,{background:'#1c1b1f',color:'#fff',border:'1px solid #593467',borderTop:'4px solid #c317ff',borderRadius:'16px',padding:'32px',maxWidth:'440px',fontFamily:'Arial, sans-serif',boxShadow:'0 20px 70px #0009'});
  const title=document.createElement('h2');title.id='audit-confirmation-title';title.textContent='Request Received';
  const text=document.createElement('p');text.textContent='We’ve received your request. Our team will get back to you shortly by email.';
  const close=document.createElement('button');close.type='button';close.textContent='Close';Object.assign(close.style,{background:'#c317ff',color:'#fff',border:'0',borderRadius:'8px',padding:'13px 22px',fontWeight:'700',cursor:'pointer'});close.addEventListener('click',()=>dialog.close());
  dialog.append(title,text,close);document.body.append(dialog);
 }
 dialog.showModal();
}
