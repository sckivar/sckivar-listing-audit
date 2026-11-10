import assert from 'node:assert/strict';
import {submitDetailedAudit} from './audit-submission.mjs';

const headers={origin:'https://audit.example','content-type':'application/json'};
const config={db:{},allow:()=>{throw Error('invalid body must not reach database');},inviteSecret:'secret'};

// No Content-Length: the worker must enforce its own byte limit before trying
// to validate an invite or persist anything.
const oversized=new Request('https://audit.example/api/detailed-audit',{method:'POST',headers,body:JSON.stringify({padding:'x'.repeat(5000)})});
assert.equal((await submitDetailedAudit(oversized,config)).status,413);

// JavaScript character count is not the UTF-8 byte count for multibyte input.
const unicode=new Request('https://audit.example/api/detailed-audit',{method:'POST',headers,body:JSON.stringify({padding:'é'.repeat(2100)})});
assert.equal((await submitDetailedAudit(unicode,config)).status,413);

const malformed=new Request('https://audit.example/api/detailed-audit',{method:'POST',headers,body:'{"email":'});
assert.equal((await submitDetailedAudit(malformed,config)).status,400);

const small=new Request('https://audit.example/api/detailed-audit',{method:'POST',headers,body:JSON.stringify({email:'x@example.com',invite:'invalid'})});
assert.equal((await submitDetailedAudit(small,config)).status,403);
