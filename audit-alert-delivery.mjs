// Deliver only after Apollo confirms the matching task. An ambiguous response
// is held for reconciliation: changing the flag twice could lose or duplicate alerts.
export async function deliverAuditAlert(db,eventId,updateFlag,now=Date.now()) {
 const row=await db.prepare("UPDATE detailed_audit_requests SET alert_state='dispatching',updated_at=? WHERE event_id=? AND state='sent' AND alert_state='pending' RETURNING contact_id,task_id,email").bind(now,eventId).first();
 if(!row){const existing=await db.prepare('SELECT state,alert_state FROM detailed_audit_requests WHERE event_id=?').bind(eventId).first();return existing?.alert_state || 'missing';}
 if(!row.contact_id || !row.task_id) { await db.prepare("UPDATE detailed_audit_requests SET alert_state='uncertain',updated_at=? WHERE event_id=? AND alert_state='dispatching'").bind(now,eventId).run(); return 'uncertain'; }
 try { await updateFlag(row.contact_id,row.email); } catch { await db.prepare("UPDATE detailed_audit_requests SET alert_state='uncertain',updated_at=? WHERE event_id=? AND alert_state='dispatching'").bind(now,eventId).run(); return 'uncertain'; }
 await db.prepare("UPDATE detailed_audit_requests SET alert_state='sent',updated_at=? WHERE event_id=? AND alert_state='dispatching'").bind(now,eventId).run(); return 'sent';
}
