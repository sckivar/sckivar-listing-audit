import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectGeminiGallery} from './gemini-gallery-analysis.mjs';
const listing={imageUrls:['https://m.media-amazon.com/images/I/a.jpg']};
const imageFetch=async()=>new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg'}});
const run=async aiFetch=>{const events=[];let reservations=0;const result=await inspectGeminiGallery({enabled:true,listing,key:'private-key',imageFetch,aiFetch,reserve:async()=>{reservations++;return true},onModelDiagnostic:value=>events.push(value)});assert.equal(reservations,1);assert.equal(events.length,1);assert.doesNotMatch(JSON.stringify(events),/private|secret|http:|https:/);return {result,event:events[0]}};

test('Gemini HTTP failure is classified without response body or headers',async()=>{
  const {result,event}=await run(async()=>new Response('secret provider body',{status:429,headers:{'x-secret':'private'}}));
  assert.deepEqual(result,{status:'unavailable',findings:[]});assert.deepEqual(event,{outcome:'http_error',httpStatus:429});
});
test('timeout and network errors retain only safe categories',async()=>{
  const t=await run(async()=>{const error=Error('secret timeout detail');error.name='TimeoutError';throw error});assert.deepEqual(t.event,{outcome:'timeout'});
  const n=await run(async()=>{throw Error('private network url')});assert.deepEqual(n.event,{outcome:'network_error'});
});
test('invalid outer or inner JSON is classified without leaking text',async()=>{
  const outer=await run(async()=>new Response('private text',{status:200}));assert.deepEqual(outer.event,{outcome:'invalid_json',httpStatus:200});
  const inner=await run(async()=>Response.json({candidates:[{content:{parts:[{text:'private malformed'}]}}]}));assert.deepEqual(inner.event,{outcome:'invalid_json',httpStatus:200});
  const shape=await run(async()=>Response.json({candidates:[{content:{parts:123}}]}));assert.deepEqual(shape.event,{outcome:'invalid_response',httpStatus:200});
});
