// Call only in a Cloudflare Worker, where CF-Connecting-IP is supplied by
// Cloudflare. No raw address is stored. Missing configuration fails closed.
export async function claimListingForIp(request, asin, secret, store) {
  if (!/^[A-Z0-9]{10}$/.test(asin)) throw new Error('Invalid ASIN');
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Visitor limit unavailable');
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || ip.length > 45 || !/^[0-9a-fA-F:.]+$/.test(ip) || !/[.:]/.test(ip)) {
    throw new Error('Visitor limit unavailable');
  }
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(`sckivar-audit-ip:${ip.toLowerCase()}`));
  const hashedIp = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  return store.claimVisitor(hashedIp, asin);
}
