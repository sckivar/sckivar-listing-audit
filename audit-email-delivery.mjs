// Prepared but not wired into the live endpoint. Notify only after the
// matching Apollo task is confirmed, and never blindly repeat an ambiguous
// send. A provider acceptance is not proof of inbox delivery.
export async function deliverAuditEmail(db,eventId,send,now=Date.now()) {
 const row=await db.prepare("UPDATE detailed_audit_requests SET alert_state='dispatching',updated_at=? WHERE event_id=? AND state='sent' AND alert_state='pending' RETURNING event_id,first_name,email,asin,contact_id,task_id").bind(now,eventId).first();
 if(!row){const existing=await db.prepare('SELECT alert_state FROM detailed_audit_requests WHERE event_id=?').bind(eventId).first();return existing?.alert_state||'missing';}
 if(!row.contact_id||!row.task_id) {
  await db.prepare("UPDATE detailed_audit_requests SET alert_state='uncertain',updated_at=? WHERE event_id=? AND alert_state='dispatching'").bind(now,eventId).run();
  return 'uncertain';
 }
 try {
  await send({eventId:row.event_id,firstName:row.first_name,email:row.email,asin:row.asin,contactId:row.contact_id});
 } catch {
  await db.prepare("UPDATE detailed_audit_requests SET alert_state='uncertain',updated_at=? WHERE event_id=? AND alert_state='dispatching'").bind(now,eventId).run();
  return 'uncertain';
 }
 await db.prepare("UPDATE detailed_audit_requests SET alert_state='sent',updated_at=? WHERE event_id=? AND alert_state='dispatching'").bind(now,eventId).run();
 return 'sent';
}
