import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {DetailedAuditQueue} from './audit-requests.mjs';
import {retryAuditRequests} from './audit-retry.mjs';

const sqlite = new DatabaseSync(':memory:');
for (const file of ['audit-request-schema.sql', 'audit-alert-migration.sql']) sqlite.exec(await readFile(new URL('./'+file, import.meta.url), 'utf8'));
const db = {prepare(sql) { let args = []; return {bind(...a) {args = a; return this;}, async first() {return sqlite.prepare(sql).get(...args) || null;}, async run() {return sqlite.prepare(sql).run(...args);}, async all() {return {results: sqlite.prepare(sql).all(...args)};}};}};
const queue = new DetailedAuditQueue(db), now = Date.now();
const eventId = 'a0a00000-0000-4000-8000-000000000001';
await queue.enqueue({eventId, firstName:'Test', email:'test@example.test', asin:'B000000001'}, now - 120000);
let tasks = 0, alerts = 0, lookupFails = true;
const adapter = {async searchContacts() {if (lookupFails) throw Error('offline'); return {complete:true, contacts:[{id:'contact', owner_id:'owner', email:'test@example.test'}]};}, async createTask() {tasks++; return 'task';}};
assert.equal((await queue.process(eventId, adapter, now - 120000)).state, 'queued');
lookupFails = false;
assert.deepEqual(await retryAuditRequests({db, adapter, addToList:async()=>{alerts++;}, now}), {attempted:1, delivered:1});
assert.equal(tasks, 1); assert.equal(alerts, 1);
assert.deepEqual(await retryAuditRequests({db, adapter, addToList:async()=>{alerts++;}, now:now+120000}), {attempted:0, delivered:0});
assert.equal(tasks, 1); assert.equal(alerts, 1);

const ambiguous = 'a0a00000-0000-4000-8000-000000000002';
await queue.enqueue({eventId:ambiguous, firstName:'Other', email:'other@example.test', asin:'B000000002'}, now - 120000);
sqlite.prepare("UPDATE detailed_audit_requests SET state='dispatching' WHERE event_id=?").run(ambiguous);
assert.deepEqual(await retryAuditRequests({db, adapter, addToList:async()=>{alerts++;}, now}), {attempted:0, delivered:0});
assert.equal(tasks, 1, 'an ambiguous task dispatch must never be repeated automatically');

// A lookup interrupted before dispatch can be reclaimed, but an old response
// must not create a second task after a new worker has claimed the request.
const stale='a0a00000-0000-4000-8000-000000000003';
await queue.enqueue({eventId:stale,firstName:'Retry',email:'retry@example.test',asin:'B000000003'},now-240000);
let resolveOld; const oldLookup=new Promise(resolve=>{resolveOld=resolve});
const oldWorker=queue.process(stale,{searchContacts:()=>oldLookup,createTask:async()=>{tasks++;return 'old-task'}},now-240000);
// Wait until the old worker has actually entered the lookup.
while ((await sqlite.prepare('SELECT state FROM detailed_audit_requests WHERE event_id=?').get(stale)).state!=='looking_up') await Promise.resolve();
const freshAdapter={searchContacts:async()=>({complete:true,contacts:[{id:'contact2',owner_id:'owner',email:'retry@example.test'}]}),createTask:async()=>{tasks++;return 'new-task'}};
assert.deepEqual(await retryAuditRequests({db,adapter:freshAdapter,addToList:async()=>{alerts++},now}),{attempted:1,delivered:1});
resolveOld({complete:true,contacts:[{id:'contact2',owner_id:'owner',email:'retry@example.test'}]});
assert.equal((await oldWorker).state,'already_claimed');
assert.equal(tasks,2,'reclaimed lookup creates exactly one new task');
