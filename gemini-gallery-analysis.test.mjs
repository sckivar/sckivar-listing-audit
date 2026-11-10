import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectGeminiGallery, validateGalleryFindings} from './gemini-gallery-analysis.mjs';

const image = i => `https://m.media-amazon.com/images/I/photo${i}.jpg`;
const listing = {title:'Example product', imageUrls:[image(1),image(2),image(3),image(4)], email:'private@example.com', firstName:'Private'};
const picture = () => new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg'}});
const finding = {imageIndexes:[1],visibleText:[],observation:'The image shows a product on a plain background.',suggestion:'Consider an additional close-up of the visible material.'};
const reply = findings => Response.json({candidates:[{content:{parts:[{text:JSON.stringify({findings})}]}}]});

test('opt-in is mandatory and incurs no network or usage reservation when absent',async()=>{
  let calls=0; const touched=async()=>{calls++; throw Error('must not run');};
  assert.deepEqual(await inspectGeminiGallery({listing,key:'private-key',reserve:touched,imageFetch:touched,aiFetch:touched}),{status:'disabled',findings:[]});
  assert.equal(calls,0);
});

test('icon-label and unreadable-text claims from the observed false positive are rejected',()=>{
  const falsePositive={imageIndexes:[3],visibleText:['THICKER HAIR','NOURISHING'],observation:'Image 3 shows four circular benefit icons beside the product.',suggestion:'Consider adding text callouts next to the icons to improve legibility on mobile viewports.'};
  assert.deepEqual(validateGalleryFindings({findings:[falsePositive]},[1,2,3]),[]);
  assert.deepEqual(validateGalleryFindings({findings:[{...finding,visibleText:undefined}]},[1]),[]);
  assert.deepEqual(validateGalleryFindings({findings:[{...finding,visibleText:['NOURISHING'],suggestion:'Add NOURISHING to communicate the benefit more clearly.'}]},[1]),[]);
  assert.deepEqual(validateGalleryFindings({findings:[{...finding,suggestion:'The text is too small and should be enlarged.'}]},[1]),[]);
});

test('one bounded Gemini request uses actual images, reserves allowance, and excludes lead information',async()=>{
  let reservations=0, aiCalls=0; const fetched=[]; let body;
  const result=await inspectGeminiGallery({enabled:true,listing,key:'private-key',
    imageFetch:async(url,options)=>{fetched.push(url);assert.equal(options.redirect,'manual');return picture()},
    reserve:async(name)=>{assert.equal(name,'gemini');reservations++;return true},
    aiFetch:async(url,options)=>{aiCalls++;assert.match(url,/generativelanguage\.googleapis\.com/);assert.equal(options.headers['x-goog-api-key'],'private-key');body=JSON.parse(options.body);return reply([finding])}
  });
  assert.equal(fetched.length,3);assert.equal(reservations,1);assert.equal(aiCalls,1);
  const raw=JSON.stringify(body);assert.doesNotMatch(raw,/private@example\.com|Private|Example product|private-key/);
  assert.equal(body.contents[0].parts.filter(x=>x.inlineData).length,3);
  assert.deepEqual(result,{status:'completed',findings:[finding]});
});

test('no allowance or malformed input never calls Gemini',async()=>{
  let aiCalls=0;
  const result=await inspectGeminiGallery({enabled:true,listing,key:'k',imageFetch:async()=>picture(),reserve:async()=>false,aiFetch:async()=>{aiCalls++;throw Error()}});
  assert.equal(result.status,'allowance_unavailable');assert.equal(aiCalls,0);
  const invalid=await inspectGeminiGallery({enabled:true,listing:{imageUrls:['http://m.media-amazon.com/images/I/x.jpg','https://m.media-amazon.com.evil.example/images/I/x.jpg','https://m.media-amazon.com/images/I/x.jpg?token=secret','https://m.media-amazon.com@evil.example/images/I/x.jpg']},key:'k',imageFetch:async()=>{throw Error('must not fetch')},reserve:async()=>{throw Error('must not reserve')}});
  assert.equal(invalid.status,'unavailable');
});

test('malformed, redirected, oversized and non-image payloads are not sent to Gemini',async()=>{
  let aiCalls=0;let n=0;
  const result=await inspectGeminiGallery({enabled:true,listing,key:'k',
    imageFetch:async()=>{n++;if(n===1)throw Error('redirect blocked');if(n===2)return new Response('html',{headers:{'content-type':'text/html'}});if(n===3)return new Response('too large',{headers:{'content-type':'image/jpeg','content-length':'700001'}});return new Response(new Uint8Array(700001),{headers:{'content-type':'image/jpeg'}})},
    reserve:async()=>true,aiFetch:async()=>{aiCalls++;throw Error()}});
  assert.equal(result.status,'unavailable');assert.equal(aiCalls,0);
});

test('oversized streamed images and invalid or throwing allowance checks fail closed',async()=>{
  let calls=0;
  const tooLarge=await inspectGeminiGallery({enabled:true,listing:{imageUrls:[image(1)]},key:'k',
    imageFetch:async()=>new Response(new Uint8Array(700001),{headers:{'content-type':'image/jpeg'}}),
    reserve:async()=>{calls++;return true},aiFetch:async()=>{calls++;throw Error()}});
  assert.equal(tooLarge.status,'unavailable');assert.equal(calls,0);
  const reserveFailed=await inspectGeminiGallery({enabled:true,listing:{imageUrls:[image(1)]},key:'k',imageFetch:async()=>picture(),
    reserve:async()=>{throw Error('database unavailable')},aiFetch:async()=>{calls++;throw Error()}});
  assert.equal(reserveFailed.status,'allowance_unavailable');assert.equal(calls,0);
});

test('invalid findings, unobserved image indexes and unverifiable page-wide claims are suppressed',()=>{
  const bad=[
    {...finding,imageIndexes:[4]}, {...finding,imageIndexes:[1,1]}, {...finding,imageIndexes:[0]},
    {...finding,suggestion:'Your listing has no A+ content and needs an upgrade.'},
    {...finding,suggestion:'Your Brand Story is absent and needs improvement.'},
    {...finding,suggestion:'Add a listing video to improve sales by 20%.'},
    {...finding,suggestion:'Customers will leave because the entire gallery is unclear.'},
    {...finding,suggestion:'See https://example.com for details.'},
    {...finding,observation:'<script>alert(1)</script>'},
    {...finding,observation:'x'},
  ];
  assert.deepEqual(validateGalleryFindings({findings:[...bad,finding,finding]},[1,2,3]),[finding]);
});

test('provider errors and invalid JSON fail closed without retries',async()=>{
  let attempts=0;
  const base={enabled:true,listing,key:'k',imageFetch:async()=>picture(),reserve:async()=>true};
  for(const response of [new Response('unavailable',{status:503}),new Response('bad-json',{status:200}),reply('not-an-array')]){
    const result=await inspectGeminiGallery({...base,aiFetch:async()=>{attempts++;return response}});
    assert.deepEqual(result,{status:'unavailable',findings:[]});
  }
  assert.equal(attempts,3);
});
