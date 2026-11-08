import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {createLeadInvite} from './lead-access.mjs';
let writes=0;
const db={prepare(){return {bind(){return this},async first(){return null},async run(){writes++}}}};
const env={AUDIT_DB:db,DETAILED_AUDIT_ENABLED:'false'};
const sample=await worker.fetch(new Request('https://example.test/api/listing-readiness?asin=B0F2PGZ7ZN'),env);
assert.equal(sample.status,200);assert.equal(writes,0);
const blocked=await worker.fetch(new Request('https://example.test/api/detailed-audit',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),env);
assert.equal(blocked.status,503);assert.equal(writes,0);
const sqlite=new DatabaseSync(':memory:');sqlite.exec(await readFile(new URL('./audit-request-schema.sql',import.meta.url),'utf8'));sqlite.exec(await readFile(new URL('./audit-rate-limit-schema.sql',import.meta.url),'utf8'));sqlite.exec(await readFile(new URL('./audit-alert-migration.sql',import.meta.url),'utf8'));
const d1={prepare(sql){let args=[];return {bind(...a){args=a;return this},async first(){return sqlite.prepare(sql).get(...args)||null},async run(){return sqlite.prepare(sql).run(...args)}}}};
const realFetch=globalThis.fetch;let tasks=0,adds=0,member=false;
const listId='6aecb40b974271001c51441f';
globalThis.fetch=async (url,options)=>{
 if(String(url).endsWith('contacts/search'))return Response.json({contacts:[{id:'0123456789abcdef01234568',owner_id:'o',email:'sam@example.test',label_ids:member?[listId]:[]}],pagination:{total_pages:1}});
 if(String(url).endsWith('/tasks')){tasks++;return Response.json({task:{id:'t'}})}
 if(String(url).endsWith('/labels/add_entity_ids_to_label_names')){adds++;const request=JSON.parse(options.body);assert.deepEqual(request.entity_ids,['0123456789abcdef01234568']);assert.deepEqual(request.label_names,['Sckivar | Brand Audit - From Email Tool (Outbound)']);member=true;return Response.json({});}
 throw Error('unexpected endpoint');
};
const body=JSON.stringify({eventId:'a0a00000-0000-4000-8000-000000000001',firstName:'Sam',email:'sam@example.test',asin:'B000000001',invite:await createLeadInvite('sam@example.test','invite-test',Date.now()+60000)});
const make=()=>new Request('https://example.test/api/detailed-audit',{method:'POST',headers:{'content-type':'application/json','origin':'https://example.test','CF-Connecting-IP':'192.0.2.1'},body});
const active={AUDIT_DB:d1,DETAILED_AUDIT_ENABLED:'true',AUDIT_IP_SECRET:'local-test-secret',APOLLO_KEY:'local-test-key',INVITE_SECRET:'invite-test',AUDIT_FLAG_FIELD_ID:'abcdefabcdefabcdefabcdef'};
try {assert.equal((await worker.fetch(make(),active)).status,202);assert.equal((await worker.fetch(make(),active)).status,202);const repeatBody=JSON.parse(body);repeatBody.eventId='a0a00000-0000-4000-8000-000000000099';const repeat=new Request('https://example.test/api/detailed-audit',{method:'POST',headers:{'content-type':'application/json',origin:'https://example.test','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(repeatBody)});assert.equal((await worker.fetch(repeat,active)).status,202);assert.equal(tasks,1);assert.equal(adds,1);assert.equal(sqlite.prepare('SELECT state FROM detailed_audit_requests').get().state,'sent');} finally {globalThis.fetch=realFetch}
console.log('Score views create no requests; detailed audit creates one task and one list event even on repeated clicks.');
