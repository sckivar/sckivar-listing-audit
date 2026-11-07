// Inactive building block: this module does not expose an HTTP endpoint or
// contact Apollo on its own. Only a server-generated stable ID may be used.
// Default to the existing Sckivar team user when a lead has no owner.
const DEFAULT_TASK_OWNER='6aca14d06a0f4c0020a845b0';
export class RequestConflict extends Error {}
export class InvalidRequest extends Error {}

export class DetailedAuditQueue {
 constructor(db){this.db=db}
 async enqueue({eventId,firstName,email,asin}, now=Date.now()){
  firstName=String(firstName||'').trim(); email=String(email||'').trim().toLowerCase(); asin=String(asin||'').trim().toUpperCase();
  if(!/^[a-f0-9-]{36}$/i.test(eventId||'') || !firstName || firstName.length>100 || /[\x00-\x1f\x7f]/.test(firstName) || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[A-Z0-9]{10}$/.test(asin)) throw new InvalidRequest();
  await this.db.prepare('INSERT OR IGNORE INTO detailed_audit_requests (event_id,email,first_name,asin,state,created_at,updated_at) VALUES (?,?,?,?,\'queued\',?,?)').bind(eventId,email,firstName,asin,now,now).run();
  let row=await this.db.prepare('SELECT event_id,email,first_name,asin,state FROM detailed_audit_requests WHERE event_id=?').bind(eventId).first();
  if (!row) row=await this.db.prepare('SELECT event_id,email,first_name,asin,state FROM detailed_audit_requests WHERE email=? AND asin=?').bind(email,asin).first();
  if(!row || row.email!==email || (row.event_id===eventId && row.first_name!==firstName) || row.asin!==asin) throw new RequestConflict();
  return {eventId:row.event_id,state:row.state};
 }
 async transition(id,from,to,now,contactId=null,taskId=null,expectedUpdatedAt=null){
  return this.db.prepare('UPDATE detailed_audit_requests SET state=?,updated_at=?,contact_id=COALESCE(?,contact_id),task_id=COALESCE(?,task_id) WHERE event_id=? AND state=? AND (? IS NULL OR updated_at=?) RETURNING event_id,email,first_name,asin,state,contact_id,updated_at').bind(to,now,contactId,taskId,id,from,expectedUpdatedAt,expectedUpdatedAt).first();
 }
 // Adapter must return a complete result set, and createTask must return a task
 // ID. It must only create a task against an existing contact; no sequence API.
 async process(eventId, adapter, now=Date.now()){
  const row=await this.transition(eventId,'queued','looking_up',now);
  if(!row) { const existing=await this.db.prepare('SELECT state,contact_id,task_id FROM detailed_audit_requests WHERE event_id=?').bind(eventId).first(); if(existing?.state==='sent' && (!existing.contact_id || !existing.task_id)) return {state:'manual_review'}; return {state:existing?.state || 'missing'}; }
  let result;
  try { result=await adapter.searchContacts(row.email); }
  catch { const reset=await this.transition(eventId,'looking_up','queued',now,null,null,row.updated_at); return {state:reset?'queued':'already_claimed'}; }
  const matches=Array.isArray(result?.contacts) ? result.contacts.filter(c=>[c.email,...(Array.isArray(c.contact_emails)?c.contact_emails.map(e=>e?.email):[])].some(e=>typeof e==='string' && e.trim().toLowerCase()===row.email)) : [];
  if(result?.complete!==true || matches.length!==1 || !matches[0]?.id){ const changed=await this.transition(eventId,'looking_up','manual_review',now,null,null,row.updated_at); return {state:changed?'manual_review':'already_claimed'}; }
  const contact=matches[0];
  if(!await this.transition(eventId,'looking_up','dispatching',now,contact.id,null,row.updated_at)) return {state:'already_claimed'};
  // Persist dispatching before the external call. A timeout or crash must be
  // reconciled by a human, never retried blindly (Apollo may have created it).
  try {
   const taskId=await adapter.createTask({contactId:contact.id,ownerId:contact.owner_id || DEFAULT_TASK_OWNER,title:'New outbound audit request',note:`Free detailed listing audit requested for ASIN ${row.asin}. Confirm the request and follow up in the existing conversation.`});
   if(typeof taskId!=='string'||!taskId.trim()) throw Error('Task confirmation unavailable');
   const saved=await this.transition(eventId,'dispatching','sent',now,contact.id,taskId);
   return {state:saved ? 'sent' : 'dispatching'};
  } catch { return {state:'dispatching'}; }
 }
}
