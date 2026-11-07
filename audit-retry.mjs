import {DetailedAuditQueue} from './audit-requests.mjs';
import {deliverAuditAlert} from './audit-alert-delivery.mjs';

// Retry only requests that are known not to have dispatched a task, and
// confirmed tasks whose list delivery has not begun. Ambiguous dispatches
// require reconciliation; blindly retrying those can create duplicate tasks.
export async function retryAuditRequests({db, adapter, addToList, now = Date.now(), limit = 25}) {
  if (!db || !adapter || typeof addToList !== 'function') throw new Error('Retry unavailable');
  const count = Math.max(1, Math.min(25, Number.isInteger(limit) ? limit : 25));
  // Contact searches have no side effects and time out in 15 seconds. Reclaim
  // only old lookups; never reclaim a possibly dispatched Apollo task. The
  // lookup timestamp fences the old worker from dispatching after reclaim.
  await db.prepare("UPDATE detailed_audit_requests SET state='queued',updated_at=? WHERE state='looking_up' AND updated_at<?").bind(now - 60000, now - 180000).run();
  const rows = await db.prepare("SELECT event_id,state,alert_state FROM detailed_audit_requests WHERE updated_at<=? AND (state='queued' OR (state='sent' AND alert_state='pending')) ORDER BY updated_at ASC LIMIT ?").bind(now - 60000, count).all();
  const queue = new DetailedAuditQueue(db);
  let attempted = 0, delivered = 0;
  for (const row of rows.results || []) {
    attempted++;
    const result = row.state === 'queued' ? await queue.process(row.event_id, adapter, now) : {state:'sent'};
    if (result.state === 'sent' && await deliverAuditAlert(db, row.event_id, addToList, now) === 'sent') delivered++;
  }
  return {attempted, delivered};
}
