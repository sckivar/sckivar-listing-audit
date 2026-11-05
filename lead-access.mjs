// Signed, expiring email-bound invitation. The token authenticates an invite,
// not mailbox ownership; forwarded links can still be used by their holder.
const enc=new TextEncoder();
const bytesTo64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const from64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
async function key(secret,usage){return crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,[usage]);}
export async function createLeadInvite(email,secret,expiresAt){
 const normalized=String(email||'').trim().toLowerCase();if(!secret||!/^\S+@\S+\.\S+$/.test(normalized)||!Number.isSafeInteger(expiresAt))throw Error('Invalid invitation');
 const payload=bytesTo64(enc.encode(JSON.stringify({email:normalized,exp:expiresAt})));
 const signature=await crypto.subtle.sign('HMAC',await key(secret,'sign'),enc.encode(payload));return payload+'.'+bytesTo64(new Uint8Array(signature));
}
export async function validateLeadInvite(token,email,secret,now=Date.now()){
 try {if(!secret||typeof token!=='string'||token.length>2048)return false;const [payload,sig,...extra]=token.split('.');if(!payload||!sig||extra.length)return false;
  if(!await crypto.subtle.verify('HMAC',await key(secret,'verify'),from64(sig),enc.encode(payload)))return false;
  const data=JSON.parse(new TextDecoder().decode(from64(payload)));return Number.isSafeInteger(data.exp)&&data.exp>now&&data.email===String(email||'').trim().toLowerCase();
 }catch{return false;}
}
