// Atomic per-IP daily limit; raw addresses are never persisted. Fail closed.
export async function allowAuditRequest(request, db, secret, now=Date.now()) {
 const ip=request.headers.get('CF-Connecting-IP');
 if(!ip || !secret || !db)return false;
 const encoder=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=await crypto.subtle.sign('HMAC',key,encoder.encode('audit-request:'+ip));
 const identity=Array.from(new Uint8Array(signature),x=>x.toString(16).padStart(2,'0')).join('');
 const day=new Date(now).toISOString().slice(0,10);
 try {
  const row=await db.prepare("INSERT INTO audit_request_limits (identity,day,used) VALUES (?,?,1) ON CONFLICT(identity,day) DO UPDATE SET used=used+1 WHERE used<5 RETURNING used").bind(identity,day).first();
  return !!row;
 } catch {return false;}
}
