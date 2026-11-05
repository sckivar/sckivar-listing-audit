// Prepared integration only: not connected to the request endpoint until
// the notification service and its sender have been configured and verified.
// The recipient is fixed so a submitted address cannot receive this alert.
const destination='partnership@sckivar.com';
export function auditEmailAdapter({apiKey,from,fetcher=fetch}) {
 if(!apiKey || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from||'')) throw new Error('Email service is not configured');
 return async ({eventId,firstName,email,asin,contactId})=>{
  if(!/^[a-f0-9-]{36}$/i.test(eventId||'') || !/^[a-f0-9]{24}$/i.test(contactId||'') || !/^[A-Z0-9]{10}$/.test(asin||'') || typeof firstName!=='string' || !firstName.trim() || /[\r\n]/.test(firstName) || typeof email!=='string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid alert');
  const text=`A lead requested a free detailed listing audit.\n\nName: ${firstName}\nEmail: ${email}\nASIN: ${asin}\nApollo contact: https://app.apollo.io/#/contacts/${contactId}\n\nPlease review the existing contact and follow up in the original conversation.`;
  const response=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{authorization:`Bearer ${apiKey}`,'content-type':'application/json','Idempotency-Key':`audit/${eventId}`},body:JSON.stringify({from,to:[destination],subject:'Free detailed listing audit requested',text})});
  if(!response.ok) throw new Error('Alert was not accepted');
  const body=await response.json();
  if(typeof body?.id!=='string'||!body.id) throw new Error('Alert confirmation unavailable');
  return body.id;
 };
}
