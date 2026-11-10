import assert from 'node:assert/strict';
import worker from './worker.mjs';

const issuer='https://team.cloudflareaccess.com',audience='audit-app';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey); publicKey.kid='test'; publicKey.use='sig';
const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const input=b({alg:'RS256',kid:'test'})+'.'+b({iss:issuer,aud:[audience],exp:Math.floor(Date.now()/1000)+60});
const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(input));
const token=input+'.'+Buffer.from(sig).toString('base64url');
let dbReads=0, network=0;
const original=globalThis.fetch;
globalThis.fetch=async url=>{network++; assert.equal(String(url),issuer+'/cdn-cgi/access/certs');return Response.json({keys:[publicKey]})};
const env={PREVIEW_DISABLED:'true',PREVIEW_SAVED_TEST:'true',ACCESS_ISSUER:issuer,ACCESS_AUDIENCE:audience,GEMINI_KEY:'placeholder',AUDIT_DB:{prepare(){dbReads++;return {bind(){return this},async first(){return null}}}}};
try {
 const request=(path,options={})=>new Request('https://preview.example'+path,options);
 for(const path of ['/','/api/listing-readiness?asin=B000000001','/api/detailed-audit','/team']) assert.equal((await worker.fetch(request(path),env)).status,404);
 assert.equal((await worker.fetch(request('/team/test-saved-status'),env)).status,401);
 assert.equal((await worker.fetch(request('/team/test-saved-listing'),env)).status,401);
 assert.equal(dbReads,0,'unauthenticated access must not read the database');
 assert.equal((await worker.fetch(request('/team/test-saved-status',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':token}}),env)).status,404);
 const res=await worker.fetch(request('/team/test-saved-status',{headers:{'Cf-Access-Jwt-Assertion':token}}),env);
 assert.equal(res.status,200); assert.equal((await res.json()).status,'NO_RESULT'); assert.equal(dbReads,1);
 const openAiOnly={...env,GEMINI_KEY:undefined,OPENAI_KEY:'old-key'};
 const disabled=await worker.fetch(request('/team/test-saved-status',{headers:{'Cf-Access-Jwt-Assertion':token}}),openAiOnly);
 assert.equal(disabled.status,503,'a legacy OpenAI key alone must not enable saved analysis');
 assert.equal(dbReads,1,'an unsupported provider must not read saved data');
 assert.equal(network,2,'only the mocked Access certificate endpoint was called for the two authenticated requests');
 assert.equal((await worker.fetch(request('/team/test-saved-status'),{...env,PREVIEW_SAVED_TEST:'false'})).status,404);
} finally {globalThis.fetch=original}
console.log('Disabled preview permits only explicitly enabled Access-protected saved diagnostics.');
