import assert from 'node:assert/strict';
import {outboundAuditList} from './audit-outbound-list.mjs';

const id='0123456789abcdef01234568';
const list='6aecb40b974271001c51441f';
const email='test@example.test';
const response=(contacts,pages=1)=>Response.json({contacts,pagination:{total_pages:pages}});
const contact=(labels=[])=>({id,email,label_ids:labels});
let calls=[];
const run=async(fn)=>{calls=[];return outboundAuditList('test',async(url,options)=>{calls.push({url:String(url),options});return fn(String(url),options) })(id,email)};

await assert.rejects(run(async(url)=>url.endsWith('/contacts/search')?response([contact([list])]):assert.fail('Existing members must not be added again')),/Existing membership/);
await assert.rejects(run(async(url)=>url.endsWith('/contacts/search')?response([contact(),contact()]):assert.fail('Ambiguous contacts must not be added')),/requires review/);
await assert.rejects(run(async(url)=>url.endsWith('/contacts/search')?response([contact()],2):assert.fail('Incomplete search must not be added')),/requires review/);
await assert.rejects(run(async(url)=>url.endsWith('/contacts/search')?response([contact()]):Response.json({})),/not confirmed/);
assert.equal(calls.filter(c=>c.url.endsWith('/labels/add_entity_ids_to_label_names')).length,1);
let added=false;
assert.equal(await run(async(url,options)=>{if(url.endsWith('/contacts/search'))return response([contact(added?[list]:[])]);const body=JSON.parse(options.body);assert.deepEqual(body.entity_ids,[id]);assert.deepEqual(body.label_names,['Sckivar | Brand Audit - From Email Tool (Outbound)']);added=true;return Response.json({});}),true);
console.log('List routing fails safely on ambiguous, incomplete, existing, or unconfirmed membership and adds only the intended contact and list.');
