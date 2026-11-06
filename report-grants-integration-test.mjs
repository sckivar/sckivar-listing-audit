import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {createLeadInvite} from './lead-access.mjs';
import {hasCompletedReport} from './report-grants.mjs';

const sql=new DatabaseSync(':memory:');
for(const f of ['schema.sql','audit-request-schema.sql','audit-rate-limit-schema.sql','audit-alert-migration.sql'])sql.exec(await readFile(new URL('./'+f,import.meta.url),'utf8'));
const db={prepare(q){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(q).get(...args)??null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return sql.prepare(q).run(...args)}}}};
const asin='B0F2PGZ7ZN',email='lead@example.test',secret='s'.repeat(32),inviteSecret='i'.repeat(32);
const invite=await createLeadInvite(email,inviteSecret,Date.now()+60_000);
const env={AUDIT_DB:db,LIVE_AUDIT_ENABLED:'true',DETAILED_AUDIT_ENABLED:'true',AUDIT_IP_SECRET:secret,INVITE_SECRET:inviteSecret,APOLLO_KEY:'fake'};
const get=()=>new Request(`https://audit.example/api/listing-readiness?asin=${asin}`,{headers:{'CF-Connecting-IP':'192.0.2.1','x-audit-email':email,'x-audit-invite':invite}});
const post=(overrides={})=>new Request('https://audit.example/api/detailed-audit',{method:'POST',headers:{origin:'https://audit.example','content-type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify({eventId:'a0a00000-0000-4000-8000-000000000001',firstName:'Test',email,asin,invite,...overrides})});
const old=globalThis.fetch;let tasks=0,lookups=0,adds=0,inList=false;
globalThis.fetch=async url=>{
 const u=String(url), list='6aecb40b974271001c51441f';
 if(u.endsWith('/contacts/search')){lookups++;return Response.json({contacts:[{id:'0123456789abcdef01234568',owner_id:'owner',email,label_ids:inList?[list]:[]}],pagination:{total_pages:1}})}
 if(u.endsWith('/tasks')){tasks++;return Response.json({task:{id:'task'}})}
 if(u.endsWith('/labels/add_entity_ids_to_label_names')){adds++;inList=true;return Response.json({})}
 throw Error('Unexpected external request');
};
try {
 assert.equal((await worker.fetch(post(),env)).status,403,'A request cannot precede a completed report');
 assert.equal(tasks,0);assert.equal(lookups,0);
 assert.equal((await worker.fetch(get(),env)).status,200);
 assert.equal(tasks,0,'Viewing the report does not notify Apollo');
 assert.equal(await hasCompletedReport(db,secret,email,asin),true);
 assert.equal(await hasCompletedReport(db,secret,email,'B000000001'),false);
 assert.equal((await worker.fetch(post({asin:'B000000001'}),env)).status,403,'A grant for another ASIN is insufficient');
 const other='other@example.test',otherInvite=await createLeadInvite(other,inviteSecret,Date.now()+60_000);
 assert.equal((await worker.fetch(post({email:other,invite:otherInvite}),env)).status,403,'A grant cannot be reused by another email');
 assert.equal(tasks,0);
 assert.equal((await worker.fetch(post(),env)).status,202);
 assert.equal((await worker.fetch(post(),env)).status,202,'Identical retries are idempotent');
 assert.equal(tasks,1);assert.equal(adds,1);
 assert.equal((await worker.fetch(get(),env)).status,200,'Same ASIN can be opened again');
 assert.ok(sql.prepare('SELECT identity_key FROM visitor_allowance').all().every(row=>!/lead@example/.test(row.identity_key)),'Grant storage must not contain raw email');
} finally {globalThis.fetch=old}
console.log('Report-bound audit requests, sample reuse, cross-lead isolation and idempotency passed offline.');
