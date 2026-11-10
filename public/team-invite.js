const form=document.getElementById('form'), email=document.getElementById('email'), status=document.getElementById('status'), result=document.getElementById('result'), link=document.getElementById('link'), generate=document.getElementById('generate');
form.addEventListener('submit',async e=>{e.preventDefault();result.hidden=true;generate.disabled=true;status.textContent='Creating link…';try{const response=await fetch('/team/invite',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:email.value})});if(!response.ok)throw Error('Unable to create a link. Please check your team access and try again.');const data=await response.json();const url=new URL(data.url);if(url.origin!=='https://audit.sckivar.com'||url.pathname!=='/listing-readiness')throw Error('Unable to create a link.');link.value=url.toString();result.hidden=false;status.textContent='Link ready.'}catch(error){status.textContent=error.message}finally{generate.disabled=false}});
document.getElementById('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(link.value);status.textContent='Link copied.'}catch{link.select();status.textContent='Select and copy the link above.'}});
/* Appended to the existing team invite page in the prototype only. The page
   itself and /team/invite remain protected by the existing Access policy. */
(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root.location.hash === '#email-helper' && root.opener) api.connect(root);
})(typeof globalThis === 'object' ? globalThis : this, function() {
  const HELPER_ORIGIN='https://sckivar-email-helper.vercel.app';
  const AUDIT_ORIGIN='https://audit.sckivar.com';
  const validEmail=x=>typeof x==='string' && x.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
  function connect(win) {
    if (win.location.origin !== AUDIT_ORIGIN || !win.opener) return false;
    let used=false;
    win.addEventListener('message',async event=>{
      if(used || event.origin!==HELPER_ORIGIN || event.source!==win.opener || event.data?.type!=='SCKIVAR_HELPER_REQUEST') return;
      const {email,nonce}=event.data;
      if(!validEmail(email) || !/^[a-f0-9]{32}$/.test(nonce||''))return;
      used=true;
      try {
        const response=await win.fetch('/team/invite',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email})});
        if(!response.ok)throw Error('unavailable');
        const {url}=await response.json(); const parsed=new URL(url);
        if(parsed.origin!==AUDIT_ORIGIN || parsed.pathname!=='/listing-readiness' || !parsed.searchParams.has('invite'))throw Error('invalid');
        win.opener.postMessage({type:'SCKIVAR_HELPER_RESULT',nonce,url:parsed.toString()},HELPER_ORIGIN);
      } catch {
        win.opener.postMessage({type:'SCKIVAR_HELPER_ERROR',nonce},HELPER_ORIGIN);
      }
    });
    win.opener.postMessage({type:'SCKIVAR_HELPER_READY'},HELPER_ORIGIN);
    return true;
  }
  return {connect};
});
