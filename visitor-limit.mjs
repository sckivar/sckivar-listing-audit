import {verifyAccessAssertion} from './access-verifier.mjs';
// The team-only test exception requires a signed Cloudflare Access assertion.
export async function claimListingForIp(request, asin, secret, store, _teamTest=false, {enforceEmail=false}={}) {
  if (!/^[A-Z0-9]{10}$/.test(asin)) throw new Error('Invalid ASIN');
  const team = await verifyAccessAssertion(request.headers.get('Cf-Access-Jwt-Assertion'), {issuer:'https://sckivar.cloudflareaccess.com',audience:'6df971922cfecb1a6a5d3e0e845d58d846883ab365789e52a966364582cd2011'});
  if (team) return true;
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Visitor limit unavailable');
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || ip.length > 45 || !/^[0-9a-fA-F:.]+$/.test(ip) || !/[.:]/.test(ip)) throw new Error('Visitor limit unavailable');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
  const hashedIp=await hash(`sckivar-audit-ip:${ip.toLowerCase()}`);
  if(!enforceEmail) return store.claimVisitor(hashedIp, asin);
  const email=String(request.headers.get('x-audit-email')||'').trim().toLowerCase();
  if(email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof store.claimVisitorPair!=='function') throw new Error('Visitor limit unavailable');
  const hashedEmail=await hash(`sckivar-audit-email:${email}`);
  return store.claimVisitorPair(hashedIp,hashedEmail,asin);
}
