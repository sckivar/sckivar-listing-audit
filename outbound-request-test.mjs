import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {createLeadInvite} from './lead-access.mjs';
const sql=new DatabaseSync(':memory:');
for(const f of ['audit-request-schema.sql','audit-rate-limit-schema.sql','audit-alert-migration.sql']) sql.exec(await readFile(new URL('./'+f,import.meta.url),'utf8'));
const db={prepare(q){let values=[];return {bind(...x){values=x;return this},async first(){return sql.prepare(q).get(...values)||null},async run(){return sql.prepare(q).run(...values)},async all(){return {results:sql.prepare(q).all(...values)}}}}};
const id='0123456789abcdef01234568', list='6aecb40b974271001c51441f';let inList=false,tasks=0,adds=0;
const original=globalThis.fetch;
globalThis.fetch=async(url,options)=>{const u=String(url);if(u.endsWith('/contacts/search'))return Response.json({contacts:[{id,owner_id:'owner',email:'test@example.test',label_ids:inList?[list]:[]}],pagination:{total_pages:1}});if(u.endsWith('/tasks')){tasks++;return Response.json({task:{id:'task'}})}if(u.endsWith('/labels/add_entity_ids_to_label_names')){adds++;inList=true;return Response.json({})}throw Error('Unexpected request')};
const invite=await createLeadInvite('test@example.test','secret',Date.now()+60000);
const req=()=>new Request('https://example.test/api/detailed-audit',{method:'POST',headers:{'content-type':'application/json',origin:'https://example.test','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify({eventId:'a0a00000-0000-4000-8000-000000000001',firstName:'Test',email:'test@example.test',asin:'B000000001',invite})});
try {const env={AUDIT_DB:db,DETAILED_AUDIT_ENABLED:'true',AUDIT_IP_SECRET:'test',APOLLO_KEY:'test',INVITE_SECRET:'secret'};assert.equal((await worker.fetch(req(),env)).status,202);assert.equal((await worker.fetch(req(),env)).status,202);assert.equal(tasks,1);assert.equal(adds,1);assert.equal(sql.prepare('select alert_state from detailed_audit_requests').get().alert_state,'sent'); inList=false; assert.equal((await worker.fetch(req(),env)).status,202); assert.equal(adds,2); assert.equal(tasks,1);} finally {globalThis.fetch=original}
console.log('One click creates one task and adds the matching lead once; retries do not repeat either action.');
// Scheduled recovery retries safe queued requests without duplicating tasks.
const retryId='a0a00000-0000-4000-8000-000000000002';
sql.prepare("INSERT INTO detailed_audit_requests(event_id,email,first_name,asin,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").run(retryId,'test@example.test','Test','B000000002','queued',Date.now()-120000,Date.now()-120000);
inList=false;const savedFetch=globalThis.fetch;globalThis.fetch=async url=>{const u=String(url);if(u.endsWith('/contacts/search'))return Response.json({contacts:[{id,owner_id:'owner',email:'test@example.test',label_ids:inList?[list]:[]}],pagination:{total_pages:1}});if(u.endsWith('/tasks')){tasks++;return Response.json({task:{id:'second-task'}})}if(u.endsWith('/labels/add_entity_ids_to_label_names')){adds++;inList=true;return Response.json({})}throw Error('Unexpected request')};
try{const config={AUDIT_DB:db,APOLLO_KEY:'test',DETAILED_AUDIT_ENABLED:'true'};await worker.scheduled({},config);assert.equal(tasks,1,'disabled recovery does nothing');await worker.scheduled({},{...config,AUDIT_RETRY_ENABLED:'true'});assert.equal(tasks,2);assert.equal(adds,3);await worker.scheduled({},{...config,AUDIT_RETRY_ENABLED:'true'});assert.equal(tasks,2,'completed work is not repeated');}finally{globalThis.fetch=savedFetch}
