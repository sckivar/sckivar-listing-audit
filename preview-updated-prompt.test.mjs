import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {previewSavedGallery} from './preview-saved-gallery.mjs';

const source={asin:'B00G49QZXM',marketplace:'US',imageUrls:['https://m.media-amazon.com/images/I/a.jpg']};
const now=Date.UTC(2026,10,10);
const oldHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({imageUrls:source.imageUrls,version:1})))),b=>b.toString(16).padStart(2,'0')).join('');
const setup=async()=>{
 const sqlite=new DatabaseSync(':memory:');for(const file of ['schema.sql','fixture-report-schema.sql'])sqlite.exec(await readFile(new URL(file,import.meta.url),'utf8'));
 sqlite.prepare('INSERT INTO provider_usage VALUES (?,?,?)').run('ai_gemini','2026-11',64);
 sqlite.prepare('INSERT INTO provider_usage VALUES (?,?,?)').run('ai_gemini_gallery_preview','2026-11',2);
 sqlite.prepare('INSERT INTO fixture_reports VALUES (?,?,?,?,?)').run('gallery-preview:'+source.asin,oldHash,1,JSON.stringify({status:'completed',retried:true}),now-1000);
 const db={prepare(query){let args=[];return{bind(...v){args=v;return this},async first(){return sqlite.prepare(query).get(...args)??null},async all(){return{results:sqlite.prepare(query).all(...args)}},async run(){return sqlite.prepare(query).run(...args)}}}};
 return{sqlite,db,store:{cachedSource:async asin=>asin===source.asin?source:null}};
};
const params=state=>({...state,asin:source.asin,key:'private',geminiCap:65,allowUpdatedPrompt:true,updatedPromptRequested:true,now});
const orig=globalThis.fetch;let imageCalls=0,modelCalls=0;
globalThis.fetch=async(url,options={})=>{
 url=String(url);
 if(url==='https://m.media-amazon.com/images/I/a.jpg'){imageCalls++;assert.equal(options.redirect,'manual');return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg'}})}
 if(url==='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'){modelCalls++;assert.doesNotMatch(options.body,/private@example\.com/);return Response.json({candidates:[{content:{parts:[{text:'{"findings":[]}'}]}}]})}
 throw Error('Unexpected network call '+url);
};
try{
 await test('one explicit updated-prompt check is atomically bounded and cached',async()=>{
  const state=await setup();const first=await previewSavedGallery(params(state));assert.equal(first.status,'completed');assert.equal(modelCalls,1);
  const again=await previewSavedGallery(params(state));assert.equal(again.status,'completed');assert.equal(modelCalls,1,'reload cannot trigger another model call');
  const read=name=>state.sqlite.prepare('SELECT used FROM provider_usage WHERE provider=? AND period=?').get(name,'2026-11')?.used;
  assert.equal(read('ai_gemini'),65);assert.equal(read('ai_gemini_gallery_preview'),3);assert.equal(read('ai_gemini_gallery_updated_prompt'),1);
  assert.equal(state.sqlite.prepare("SELECT count(*) AS n FROM provider_usage WHERE provider IN ('serpapi','rainforest','brightdata')").get().n,0);
 });
 await test('both explicit controls, exact history, saved image fingerprint and remaining shared allowance are required',async()=>{
  for(const scenario of ['missing-flag','missing-query','wrong-history','wrong-fingerprint','too-few','too-many','already-used','shared-cap','wrong-month']){
   const state=await setup(),p=params(state);if(scenario==='missing-flag')p.allowUpdatedPrompt=false;if(scenario==='missing-query')p.updatedPromptRequested=false;
   if(scenario==='wrong-history')state.sqlite.prepare('DELETE FROM fixture_reports').run();
   if(scenario==='wrong-fingerprint')state.sqlite.prepare("UPDATE fixture_reports SET source_hash='wrong'").run();
   if(scenario==='too-few')state.sqlite.prepare("UPDATE provider_usage SET used=1 WHERE provider='ai_gemini_gallery_preview'").run();
   if(scenario==='too-many')state.sqlite.prepare("UPDATE provider_usage SET used=3 WHERE provider='ai_gemini_gallery_preview'").run();
   if(scenario==='already-used')state.sqlite.prepare('INSERT INTO provider_usage VALUES (?,?,?)').run('ai_gemini_gallery_updated_prompt','2026-11',1);
   if(scenario==='shared-cap')p.geminiCap=64;if(scenario==='wrong-month')p.now=Date.UTC(2026,11,1);
   const before=modelCalls,result=await previewSavedGallery(p);assert.equal(result.status,'allowance_unavailable',scenario);assert.equal(modelCalls,before,scenario+' cannot call Gemini');
  }
 });
} finally {globalThis.fetch=orig}
