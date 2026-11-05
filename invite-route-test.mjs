import assert from 'node:assert/strict';
import worker from './worker.mjs';
const req=new Request('https://sckivar.com/team/invite',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'lead@example.com'})});
let response=await worker.fetch(req, {INVITE_SECRET:'x'.repeat(32)});assert.equal(response.status,401);
response=await worker.fetch(new Request('https://sckivar.com/team/invite'),{});assert.equal(response.status,405);
for (const path of ['/team','/team/invite.js']) {
  response=await worker.fetch(new Request('https://sckivar.com'+path),{});
  assert.equal(response.status,401);
}
console.log('Invitation route fails closed without team access.');
