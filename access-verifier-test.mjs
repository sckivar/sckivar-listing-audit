import assert from 'node:assert/strict';
import {verifyAccessAssertion} from './access-verifier.mjs';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey); publicKey.kid='test'; publicKey.use='sig';
const b=x=>Buffer.from(typeof x==='string'?x:JSON.stringify(x)).toString('base64url');
const claims={iss:'https://team.cloudflareaccess.com',aud:['audit-app'],exp:Math.floor(Date.now()/1000)+60};
async function token(payload=claims){const input=b({alg:'RS256',kid:'test'})+'.'+b(payload);const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(input));return input+'.'+Buffer.from(sig).toString('base64url')}
const fetcher=async()=>Response.json({keys:[publicKey]});const options={issuer:claims.iss,audience:'audit-app',fetcher};
assert(await verifyAccessAssertion(await token(),options));
assert(!await verifyAccessAssertion(await token({...claims,aud:['other']}),options));
assert(!await verifyAccessAssertion(await token({...claims,exp:1}),options));
assert(!await verifyAccessAssertion(await token({...claims,iss:'https://evil.example'}),options));
const valid=await token();assert(!await verifyAccessAssertion(valid.slice(0,-4)+'AAAA',options));
assert(!await verifyAccessAssertion(valid,{...options,fetcher:async()=>new Response('',{status:503})}));
console.log('Access assertion signatures, issuer, audience and expiry verified.');
