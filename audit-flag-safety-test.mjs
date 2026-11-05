import assert from 'node:assert/strict';
import {auditFlagAdapter} from './audit-flag.mjs';

const id = 'a'.repeat(24), field = 'b'.repeat(24);
async function attempt(labels) {
 let updates = 0;
 const fetcher = async (url, options) => {
  if (options.method === 'PATCH') {
   updates++;
   return {ok: true, json: async () => ({contact: {id, typed_custom_fields: {[field]: true}}})};
  }
  return {ok: true, json: async () => ({pagination: {total_pages: 1}, contacts: [{id, email: 'test@example.com', label_ids: labels}]})};
 };
 const run = () => auditFlagAdapter('test', field, fetcher)(id, 'test@example.com');
 return {run, get updates() {return updates;}};
}
for (const labels of [undefined, ['6acbb33cc0c8f6001c949141']]) {
 const test = await attempt(labels);
 await assert.rejects(test.run, /safe alert routing/);
 assert.equal(test.updates, 0);
}
const safe = await attempt([]);
assert.equal(await safe.run(), true);
assert.equal(safe.updates, 1);
let updates=0;
const secondaryFetcher=async (url,options)=> options.method==='PATCH'
 ? (updates++, {ok:true,json:async()=>({contact:{id,typed_custom_fields:{[field]:true}}})})
 : {ok:true,json:async()=>({pagination:{total_pages:1},contacts:[{id,email:'other@example.com',contact_emails:[{email:'test@example.com'}],label_ids:[]}]})};
assert.equal(await auditFlagAdapter('test',field,secondaryFetcher)(id,'test@example.com'),true);
assert.equal(updates,1);
const duplicateFetcher=async()=>({ok:true,json:async()=>({pagination:{total_pages:1},contacts:[{id,email:'test@example.com',label_ids:[]},{id:'c'.repeat(24),email:'test@example.com',label_ids:[]}]})});
await assert.rejects(()=>auditFlagAdapter('test',field,duplicateFetcher)(id,'test@example.com'),/requires review/);
console.log('Apollo alert safety checks passed');
