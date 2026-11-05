import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {createLeadInvite} from './lead-access.mjs';
const sqlite=new DatabaseSync(':memory:');
for (const f of ['audit-request-schema.sql','audit-rate-limit-schema.sql','audit-alert-migration.sql']) sqlite.exec(await readFile(new URL('./'+f,import.meta.url),'utf8'));
const db={prepare(sql){let args=[];return {bind(...a){args=a;return this},async first(){return sqlite.prepare(sql).get(...args)||null},async run(){return sqlite.prepare(sql).run(...args)}}}};
const env={AUDIT_DB:db,DETAILED_AUDIT_ENABLED:'true',AUDIT_IP_SECRET:'test',APOLLO_KEY:'test',INVITE_SECRET:'test',AUDIT_EMAIL_KEY:'test',AUDIT_EMAIL_FROM:'alerts@example.test'};
const invite=await createLeadInvite('sam@example.test','test',Date.now()+60000);
const request=()=>new Request('https://example.test/api/detailed-audit',{method:'POST',headers:{'content-type':'application/json',origin:'https://example.test','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify({eventId:'a0a00000-0000-4000-8000-000000000001',firstName:'Sam',email:'sam@example.test',asin:'B000000001',invite})});
const old=globalThis.fetch;let tasks=0;
globalThis.fetch=async url=>{if(String(url).endsWith('contacts/search'))return Response.json({contacts:[{id:'c',owner_id:'o',email:'sam@example.test'}],pagination:{total_pages:1}});tasks++;throw Error('uncertain network failure')};
try {assert.equal((await worker.fetch(request(),env)).status,503);assert.equal((await worker.fetch(request(),env)).status,503);assert.equal(tasks,1);assert.equal(sqlite.prepare('SELECT state FROM detailed_audit_requests').get().state,'dispatching');}finally{globalThis.fetch=old}
console.log('Unconfirmed Apollo tasks do not produce a success response or duplicate task.');
