import {ListLookupUnavailable} from './audit-outbound-list.mjs';

// Deliver only after Apollo confirms the matching task. An ambiguous response
// is held for reconciliation: changing the flag twice could lose or duplicate alerts.
export async function deliverAuditAlert(db,eventId,updateFlag,now=Date.now()) {
 const row=await db.prepare("UPDATE detailed_audit_requests SET alert_state='dispatching',updated_at=? WHERE event_id=? AND state='sent' AND alert_state='pending' RETURNING contact_id,task_id,email").bind(now,eventId).first();
 if(!row){
  const existing=await db.prepare('SELECT state,alert_state,contact_id,task_id,email FROM detailed_audit_requests WHERE event_id=?').bind(eventId).first();
  // Replaying a completed request must not start another list-added event.
  // The stored status records dispatch, not proof of inbox delivery.
  if(existing?.state==='sent' && existing.alert_state==='sent' && existing.contact_id && existing.task_id){
   return 'sent';
  }
  return existing?.alert_state || 'missing';
 }
 if(!row.contact_id || !row.task_id) { await db.prepare("UPDATE detailed_audit_requests SET alert_state='uncertain',updated_at=? WHERE event_id=? AND alert_state='dispatching'").bind(now,eventId).run(); return 'uncertain'; }
 try {
  const outcome=await updateFlag(row.contact_id,row.email);
  // Existing membership cannot fire a new list-added event. Keep the task,
  // but do not label its team notification as delivered without evidence.
  if(outcome==='already_member') throw Error('No new list-added event');
 } catch (error) {
  const next=error instanceof ListLookupUnavailable ? 'pending' : 'uncertain';
  await db.prepare("UPDATE detailed_audit_requests SET alert_state=?,updated_at=? WHERE event_id=? AND alert_state='dispatching'").bind(next,now,eventId).run();
  return next;
 }
 await db.prepare("UPDATE detailed_audit_requests SET alert_state='sent',updated_at=? WHERE event_id=? AND alert_state='dispatching'").bind(now,eventId).run(); return 'sent';
}
