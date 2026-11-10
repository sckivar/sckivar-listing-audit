import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {deliverAuditAlert} from './audit-alert-delivery.mjs';
import {outboundAuditList} from './audit-outbound-list.mjs';
import {retryAuditRequests} from './audit-retry.mjs';

const sqlite=new DatabaseSync(':memory:');
for(const file of ['audit-request-schema.sql','audit-alert-migration.sql'])
 sqlite.exec(await readFile(new URL('./'+file,import.meta.url),'utf8'));
const db={prepare(sql){let args=[];return {bind(...a){args=a;return this;},async first(){return sqlite.prepare(sql).get(...args)||null;},async run(){return sqlite.prepare(sql).run(...args);},async all(){return {results:sqlite.prepare(sql).all(...args)};}};}};
const now=Date.now(), email='test@example.test', id='0123456789abcdef01234567', list='6aecb40b974271001c51441f';
function seed(eventId){sqlite.prepare("INSERT INTO detailed_audit_requests (event_id,email,first_name,asin,state,contact_id,task_id,created_at,updated_at,alert_state) VALUES (?,?,?,?,?,?,?,?,?,?)").run(eventId,email,'Test','B000000001','sent',id,'task',now-240000,now-240000,'pending');}
const event='11111111-1111-4111-8111-111111111111';seed(event);
let failLookup=true, adds=0, member=false;
const fetcher=async url=>{
 if(url.endsWith('/contacts/search')){
  if(failLookup)throw Error('temporary outage');
  return Response.json({pagination:{total_pages:1},contacts:[{id,email,label_ids:member?[list]:[]}]});
 }
 if(url.endsWith('/labels/add_entity_ids_to_label_names')){adds++;member=true;return Response.json({});}
 throw Error('Unexpected request');
};
const update=outboundAuditList('test-key',fetcher);
assert.equal(await deliverAuditAlert(db,event,update,now-120000),'pending');
assert.equal(adds,0,'lookup failure cannot dispatch the list update');
failLookup=false;
assert.deepEqual(await retryAuditRequests({db,adapter:{},addToList:update,now}),{attempted:1,delivered:1});
assert.equal(adds,1,'the recovered lookup triggers exactly one list update');
assert.deepEqual(await retryAuditRequests({db,adapter:{},addToList:update,now:now+120000}),{attempted:0,delivered:0});
assert.equal(adds,1,'a successful update is not repeated');
const other='22222222-2222-4222-8222-222222222222';
sqlite.prepare("UPDATE detailed_audit_requests SET asin='B000000002' WHERE event_id=?").run(event);
seed(other);member=false;
const ambiguous=outboundAuditList('test-key',async url=>{
 if(url.endsWith('/contacts/search'))return Response.json({pagination:{total_pages:1},contacts:[{id,email,label_ids:[]}]});
 adds++;throw Error('connection lost after dispatch');
});
assert.equal(await deliverAuditAlert(db,other,ambiguous,now-120000),'uncertain');
assert.deepEqual(await retryAuditRequests({db,adapter:{},addToList:ambiguous,now}),{attempted:0,delivered:0});
assert.equal(adds,2,'an ambiguous update is never dispatched again');
console.log('Pre-dispatch lookup failures retry safely; ambiguous updates never replay.');
