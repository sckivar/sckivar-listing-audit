// Issue invitations only after the caller has been authenticated by a trusted
// server-side verifier. The invitation signing secret is never sent to clients.
import {createLeadInvite} from './lead-access.mjs';

export async function issueLeadInvite(request, {authorize, secret, baseUrl, now = Date.now()}) {
  const headers = {'cache-control':'no-store','content-type':'application/json; charset=utf-8'};
  if (request.method !== 'POST') return Response.json({error:'Method not allowed.'},{status:405,headers:{...headers,allow:'POST'}});
  if (typeof authorize !== 'function' || !await authorize(request)) return Response.json({error:'Unauthorized.'},{status:401,headers});
  let input;
  try { input = await request.json(); } catch { return Response.json({error:'Invalid request.'},{status:400,headers}); }
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({error:'Enter a valid email address.'},{status:400,headers});
  let base;
  try { base = new URL(baseUrl); } catch { return Response.json({error:'Invitation service unavailable.'},{status:503,headers}); }
  if (base.protocol !== 'https:' || !secret || secret.length < 32) return Response.json({error:'Invitation service unavailable.'},{status:503,headers});
  const invite = await createLeadInvite(email, secret, now + 30*24*60*60*1000);
  base.search = ''; base.hash = ''; base.searchParams.set('invite',invite);
  return Response.json({url:base.toString()}, {headers});
}
