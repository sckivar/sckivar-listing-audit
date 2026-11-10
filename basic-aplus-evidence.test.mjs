import test from 'node:test';
import assert from 'node:assert/strict';
import {aplusTier} from './premium-aplus-evidence.mjs';
import {rainforest} from './listing-providers.mjs';
import {retrieveListing} from './retrieve.mjs';
import {safeCreativeEvidence} from './creative-provenance.mjs';
import {AuditStore} from './store.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import './public/listing-readiness-assessment.js';

const basic='<div id="aplus_feature_div"><div class="celwidget aplus-module module-9 aplus-standard"><p>Product details</p></div></div>';
const premium='<div class="aplus-module premium-module-12-nav-carousel aplus-premium">Premium</div>';
const plus=body=>({has_a_plus_content:true,body});
test('standard requires a named product module; brand, hidden, malformed, unscoped or conflicting markup is unknown',()=>{
  assert.equal(aplusTier(plus(basic)),'basic');
  assert.equal(aplusTier(plus('<div class="aplus-module 3p-module-b aplus-standard">Details</div>')),'basic');
  assert.equal(aplusTier(plus(premium)),'premium');
  for(const body of [basic+premium,basic.replace('aplus_feature_div','aplusBrandStory_feature_div'),basic.replace('module-9','module-9" hidden="true'),basic.replace('module-9',''),basic.replace('class=','data-class='),basic.replace('</div></div>','</div>')])assert.equal(aplusTier(plus(body)),'unknown',body);
  assert.equal(aplusTier({has_a_plus_content:false,body:basic}),'unknown');
});
test('same-ASIN supplement carries documented standard type to the report without a second lookup',async()=>{
  const asin='B012345678',now=1790000000000;
  const sqlite=new DatabaseSync(':memory:');sqlite.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sqlite.prepare(query).get(...args)??null},async all(){return{results:sqlite.prepare(query).all(...args)}},async run(){return sqlite.prepare(query).run(...args)}}}};
  const store=new AuditStore(db);let calls=0;
  const source=rainforest('unused',async()=>{calls++;return Response.json({request_info:{success:true},product:{asin,title:'Sample product',a_plus_content:plus(basic)}})});
  const result=await retrieveListing({request:new Request('https://audit.example'),asin,store,adapters:{serpapi:async()=>({asin,title:'Sample product',bullets:['A useful feature with enough detail'],marketplace:'US',aPlus:null,brandStory:null}),rainforest:source},caps:{audit:10,serpapi:10,rainforest:10},teamTest:true,enforceVisitorLimit:false,allowNewCreativeSupplement:true,rainforestSupplementCap:10,now});
  const safe=safeCreativeEvidence(result.data);
  assert.equal(safe.aPlusType,'basic');assert.equal(safe.creativeSupplement.aPlusType,'basic');
  assert.match(globalThis.SckivarAssessment.assess(safe).visual.aPlus,/Premium A\+/);assert.equal(calls,1);
  const repeated=await retrieveListing({request:new Request('https://audit.example'),asin,store,adapters:{rainforest:source},caps:{audit:10,rainforest:10},teamTest:true,enforceVisitorLimit:false,allowNewCreativeSupplement:true,rainforestSupplementCap:10,now});
  assert.equal(repeated.data.aPlusType,'basic');assert.equal(calls,1);
  assert.equal(safeCreativeEvidence({...safe,creativeSupplement:{...safe.creativeSupplement,asinVerified:'B000000000'}}).aPlusType,'unknown');
});
