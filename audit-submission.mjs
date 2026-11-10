import {DetailedAuditQueue, InvalidRequest, RequestConflict} from './audit-requests.mjs';
import {validateLeadInvite} from './lead-access.mjs';

// A client may omit or falsify Content-Length. Stop reading at the byte
// limit instead of buffering an arbitrarily large request before checking it.
async function readJsonBody(request, limit) {
 if (!request.body) throw new Error('Invalid request');
 const reader=request.body.getReader();
 const chunks=[]; let length=0;
 try {
  while(true) {
   const {done,value}=await reader.read();
   if(done) break;
   length+=value.byteLength;
   if(length>limit){try {await reader.cancel();} catch {} throw new RangeError('Request too large');}
   chunks.push(value);
  }
 } finally {reader.releaseLock();}
 const bytes=new Uint8Array(length);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}

// The caller provides an abuse-control function and server-generated ID. This
// module never invokes Apollo until an explicit detailed-audit submission.
export async function submitDetailedAudit(request, {db, allow, inviteSecret, publicAccess=false, now=()=>Date.now()}) {
 if (request.method !== 'POST') return Response.json({error:'Method not allowed'}, {status:405,headers:{allow:'POST'}});
 const origin=request.headers.get('origin');
 if(!origin || origin!==new URL(request.url).origin) return Response.json({error:'Invalid request origin'}, {status:403});
 if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return Response.json({error:'Invalid request'}, {status:415});
 const length=Number(request.headers.get('content-length')); if(Number.isFinite(length)&&length>4096)return Response.json({error:'Invalid request'}, {status:413});
 let payload; try { payload=await readJsonBody(request,4096); if(!payload || typeof payload!=='object' || Array.isArray(payload))throw Error(); } catch(error) {return Response.json({error:'Invalid request'}, {status:error instanceof RangeError?413:400})}
 if(!publicAccess && !await validateLeadInvite(payload.invite,payload.email,inviteSecret,now()))return Response.json({error:'Use the email address associated with your invitation.'},{status:403});
 if(!db || typeof allow!=='function' || !await allow(request))return Response.json({error:'Please try again later'}, {status:429});
 // A per-click idempotency token is retained by the browser when retrying a
 // failed request; it is not generated anew for each network attempt.
 const eventId=String(payload.eventId||'');
 try {const saved=await new DetailedAuditQueue(db).enqueue({eventId,firstName:payload.firstName,email:payload.email,asin:payload.asin},now());return Response.json({accepted:true,eventId:saved.eventId},{status:202,headers:{'cache-control':'no-store'}})}
 catch(e){if(e instanceof InvalidRequest)return Response.json({error:'Check your details and try again'},{status:400});if(e instanceof RequestConflict)return Response.json({error:'This request does not match the original submission'},{status:409});return Response.json({error:'Unable to save your request'},{status:503})}
}
