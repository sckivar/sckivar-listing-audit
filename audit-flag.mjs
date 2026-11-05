// Only an explicit, verified detailed-audit request may call this adapter.
export function auditFlagAdapter(key, fieldId, fetcher = fetch) {
 if (!key || !/^[a-f0-9]{24}$/i.test(fieldId)) throw new Error('Missing configuration');
 return async (contactId, email) => {
  if (!/^[a-f0-9]{24}$/i.test(contactId)) throw new Error('Invalid contact');
  if (typeof email !== 'string' || !email) throw new Error('Missing contact email');
  const lookup = await fetcher('https://api.apollo.io/api/v1/contacts/search', {method:'POST',headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Api-Key':key},body:JSON.stringify({q_keywords:email,per_page:100,page:1})});
  if (!lookup.ok) throw new Error('Apollo lookup failed');
  const found = await lookup.json();
  const matches = (found?.contacts || []).filter(c => c.id === contactId && String(c.email || '').trim().toLowerCase() === email.trim().toLowerCase());
  if (found?.pagination?.total_pages !== 1 || matches.length !== 1 || matches[0].typed_custom_fields?.[fieldId] === true) throw new Error('Alert state requires review');
  const response = await fetcher('https://api.apollo.io/api/v1/contacts/' + contactId, {method:'PATCH',headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Api-Key':key},body:JSON.stringify({typed_custom_fields:{[fieldId]:true}})});
  if (!response.ok) throw new Error('Apollo update failed');
  const data=await response.json();
  if (data?.contact?.id!==contactId || data.contact.typed_custom_fields?.[fieldId] !== true) throw new Error('Apollo update not confirmed');
  return true;
 };
}
