// Persist proof that this invited email received this ASIN's report. The
// existing visitor table holds only HMAC identities, never raw email or IP.
// A separate domain and ASIN in the MAC keep grants independent of visitor
// quota keys, while allowing verified team members to test multiple listings.
const encoder=new TextEncoder();
async function grantIdentity(email,asin,secret) {
 const normalized=String(email||'').trim().toLowerCase(), id=String(asin||'').trim().toUpperCase();
 if(normalized.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || !/^[A-Z0-9]{10}$/.test(id) || typeof secret!=='string' || secret.length<32) throw Error('Report grant unavailable');
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const digest=await crypto.subtle.sign('HMAC',key,encoder.encode(`sckivar-audit-report:${normalized}:${id}`));
 return {identity:Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join(''),asin:id};
}
export async function recordCompletedReport(db,secret,email,asin,now=Date.now()) {
 const id=await grantIdentity(email,asin,secret);
 const row=await db.prepare(`INSERT INTO visitor_allowance (identity_key,asin,created_at)
   VALUES (?,?,?) ON CONFLICT(identity_key) DO UPDATE SET asin=excluded.asin
   WHERE visitor_allowance.asin=excluded.asin RETURNING asin`).bind(id.identity,id.asin,now).first();
 return row?.asin===id.asin;
}
export async function hasCompletedReport(db,secret,email,asin) {
 const id=await grantIdentity(email,asin,secret);
 const row=await db.prepare('SELECT asin FROM visitor_allowance WHERE identity_key=? AND asin=?').bind(id.identity,id.asin).first();
 return row?.asin===id.asin;
}
