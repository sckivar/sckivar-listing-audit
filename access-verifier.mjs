// Verify a Cloudflare Access assertion with a configured team issuer and app
// audience. The expected values come from server configuration, never the JWT.
const decode = value => Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
const json = value => JSON.parse(new TextDecoder().decode(decode(value)));
export async function verifyAccessAssertion(token,{issuer,audience,fetcher=fetch,now=Date.now()}={}) {
 try {
  const base=new URL(issuer); if(base.protocol!=='https:' || base.pathname!=='/' || base.search || base.hash || !audience || typeof token!=='string' || token.length>8192) return false;
  const parts=token.split('.'); if(parts.length!==3) return false;
  const head=json(parts[0]), claims=json(parts[1]);
  if(head.alg!=='RS256'||typeof head.kid!=='string'||claims.iss!==base.origin || !Number.isFinite(claims.exp) || claims.exp<=now/1000 || (claims.nbf!=null && (!Number.isFinite(claims.nbf)||claims.nbf>now/1000))) return false;
  if(!(Array.isArray(claims.aud) ? claims.aud.includes(audience) : claims.aud===audience)) return false;
  const response=await fetcher(new URL('/cdn-cgi/access/certs',base),{signal:AbortSignal.timeout(5000)}); if(!response.ok) return false;
  const jwks=await response.json(); const key=jwks?.keys?.find(k=>k.kid===head.kid && k.kty==='RSA' && (!k.use||k.use==='sig')); if(!key)return false;
  const imported=await crypto.subtle.importKey('jwk',key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',imported,decode(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
 } catch { return false; }
}
