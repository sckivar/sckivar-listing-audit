// Add only an already-verified contact after a detailed-audit request.
// This endpoint is permissioned separately by Apollo and uses no credits.
export class ListLookupUnavailable extends Error {}
class ContactRequiresReview extends Error {}

export function outboundAuditList(key, fetcher=fetch) {
 if(!key) throw Error('Missing Apollo key');
 return async (contactId, email) => {
  if(!/^[a-f0-9]{24}$/i.test(contactId||'')) throw Error('Invalid contact');
  if(typeof email!=='string' || !email.trim())throw Error('Missing email');
  const search=async()=>{
   const r=await fetcher('https://api.apollo.io/api/v1/contacts/search',{method:'POST',headers:{'content-type':'application/json','x-api-key':key},body:JSON.stringify({q_keywords:email,per_page:100,page:1}),signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error('Contact lookup failed');
   const data=await r.json();
   const matches=(data.contacts||[]).filter(c=>[c.email,...(Array.isArray(c.contact_emails)?c.contact_emails.map(e=>e?.email):[])].some(e=>typeof e==='string'&&e.trim().toLowerCase()===email.trim().toLowerCase()));
   if(data.pagination?.total_pages!==1||matches.length!==1||matches[0].id!==contactId||!Array.isArray(matches[0].label_ids))throw new ContactRequiresReview('Contact requires review');
   return matches[0];
  };
  const listId='6aecb40b974271001c51441f';
  // Membership alone does not trigger Apollo's "added to list" workflow.
  // Distinguish it from a newly added contact so callers can avoid claiming
  // a new notification was sent when no workflow event occurred.
  let contact;
  try { contact=await search(); }
  catch (error) { if(error instanceof ContactRequiresReview)throw error; throw new ListLookupUnavailable('List lookup failed before dispatch'); }
  if(contact.label_ids.includes(listId))return 'already_member';
  const response=await fetcher('https://api.apollo.io/api/v1/labels/add_entity_ids_to_label_names',{
   method:'POST',headers:{'content-type':'application/json','x-api-key':key},
   body:JSON.stringify({entity_ids:[contactId],label_names:['Sckivar | Brand Audit - From Email Tool (Outbound)'],modality:'contacts',async:false}),
   signal:AbortSignal.timeout(15000)
  });
  if(!response.ok)throw Error('List update unconfirmed');
  // Apollo can return 200 even when nothing changed.
  if(!(await search()).label_ids.includes(listId))throw Error('List update not confirmed');
  return 'added';
 };
}
