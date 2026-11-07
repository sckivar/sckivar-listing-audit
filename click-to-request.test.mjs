import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import sample from './sample.mjs';
import {createLeadInvite} from './lead-access.mjs';
import {installDetailedAuditButton} from './public/detailed-audit-button.mjs';

const sql=new DatabaseSync(':memory:');
for (const file of ['schema.sql','fixture-report-schema.sql','audit-request-schema.sql','audit-rate-limit-schema.sql','audit-alert-migration.sql']) sql.exec(await readFile(new URL('./'+file,import.meta.url),'utf8'));
const db={prepare(query){let args=[];return {bind(...v){args=v;return this;},async first(){return sql.prepare(query).get(...args)||null;},async run(){return sql.prepare(query).run(...args);},async all(){return {results:sql.prepare(query).all(...args)};}};}};
const email='test@example.test', secret='s'.repeat(40), invite=await createLeadInvite(email,secret,Date.now()+60000), id='0123456789abcdef01234568', list='6aecb40b974271001c51441f';
const ids=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const anchors=sample.bullets.flatMap(x=>[x.slice(0,45),x.slice(65,110)]);
const output={semantic:ids.map((id,i)=>i<9?{id,status:i===2?'partial':'evident',evidence:anchors[i],issue:'Clarify the time needed to apply the strip.'}:{id,status:'not_applicable'}),questions:Array.from({length:10},(_,i)=>({question:`Pneuma buyer question ${i}?`,priority:'must',...(i<5?{status:i===0?'partial':'evident',evidence:anchors[i],issue:'Clarify how long the adhesive lasts during activity.'}:{status:'insufficient'})}))};
const env={AUDIT_DB:db,AUDIT_IP_SECRET:'x'.repeat(40),INVITE_SECRET:secret,DETAILED_AUDIT_ENABLED:'true',LIVE_AUDIT_ENABLED:'true',APOLLO_KEY:'fake',CF_AI_MONTHLY_CAP:'1',AI:{run:async()=>({response:JSON.stringify(output)})}};
let tasks=0, additions=0, member=false;
const prior=globalThis.fetch;
globalThis.fetch=async url=>{
  if(String(url).endsWith('/contacts/search'))return Response.json({contacts:[{id,owner_id:'owner',email,label_ids:member?[list]:[]}],pagination:{total_pages:1}});
  if(String(url).endsWith('/tasks')){tasks++;return Response.json({task:{id:'task'}});}
  if(String(url).endsWith('/labels/add_entity_ids_to_label_names')){additions++;member=true;return Response.json({});}
  throw Error('Unexpected provider request');
};
try {
  const headers={'CF-Connecting-IP':'192.0.2.1','x-audit-email':email,'x-audit-invite':invite,'x-audit-report-version':'rules-v6'};
  const score=await worker.fetch(new Request(`https://audit.example.test/api/listing-readiness?asin=${sample.asin}`,{headers}),env);
  assert.equal(score.status,200);assert.equal((await score.json()).data.historicalSnapshot,true);
  assert.equal(tasks,0);assert.equal(additions,0,'viewing a report never alerts Apollo');
  let click,confirmed=0,requests=0,errors=[],background=[];
  const fields={'first-name':{value:'Test'},'lead-email':{value:email,validity:{valid:true}},asin:{value:sample.asin}};
  const document={location:{href:`https://audit.example.test/?invite=${invite}`},getElementById:id=>fields[id],addEventListener:(_type,handler)=>{click=handler;}};
  installDetailedAuditButton({document,makeId:()=> 'a0a00000-0000-4000-8000-000000000001',onSuccess:()=>confirmed++,onError:error=>errors.push(error),fetcher:async(path,options)=>{requests++;return worker.fetch(new Request('https://audit.example.test'+path,{...options,headers:{...options.headers,origin:'https://audit.example.test','CF-Connecting-IP':'192.0.2.1'}}),env,{waitUntil:work=>background.push(work)});}});
  const report={dataset:{auditAsin:sample.asin,auditEmail:email}};
  const button={closest:()=>report,setAttribute(){},removeAttribute(){}};
  const event={target:{closest:()=>button},preventDefault(){}};
  await click(event);await click(event);
  assert.equal(tasks,1);assert.equal(additions,1);assert.equal(requests,1,'a confirmed request is not sent again');assert.equal(confirmed,2);assert.deepEqual(errors,[]);
  assert.equal(background.length,1,'only the audit request starts protected delivery');await Promise.all(background);
} finally {globalThis.fetch=prior;}
