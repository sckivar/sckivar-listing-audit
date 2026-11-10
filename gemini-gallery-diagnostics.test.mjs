import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectGeminiGallery} from './gemini-gallery-analysis.mjs';
const urls=[1,2,3].map(i=>`https://m.media-amazon.com/images/I/${i}.jpg`);

test('only safe image status, type and size diagnostics are exposed; redirects are never followed',async()=>{
  let reservations=0, models=0;const seen=[];
  const listing={imageUrls:urls};
  const output=await inspectGeminiGallery({enabled:true,listing,key:'hidden-key',
    reserve:async()=>{reservations++;return true}, aiFetch:async()=>{models++;throw Error('must not call')},
    onImageDiagnostic:value=>seen.push(value),
    imageFetch:async(url,options)=>{
      assert.equal(options.redirect,'manual');
      if(url===urls[0])return new Response(null,{status:302,headers:{location:'https://secret.example/?token=secret'}});
      if(url===urls[1])return new Response('denied',{status:403,headers:{'content-type':'text/html'}});
      return new Response('x',{status:200,headers:{'content-type':'image/jpeg','content-length':'999999'}});
    }});
  assert.deepEqual(output,{status:'unavailable',findings:[]});assert.equal(reservations,0);assert.equal(models,0);
  seen.sort((a,b)=>a.index-b.index);
  assert.deepEqual(seen,[{index:1,outcome:'redirect',httpStatus:302},{index:2,outcome:'http_error',httpStatus:403,contentType:'text/html'},{index:3,outcome:'declared_too_large',httpStatus:200,contentType:'image/jpeg',declaredBytes:999999}]);
  assert.doesNotMatch(JSON.stringify(seen),/secret|https?:|hidden-key|token/);
});

test('oversized streams, unsupported types and timeout errors are classified without raw exception data',async()=>{
  const seen=[];let n=0;
  const result=await inspectGeminiGallery({enabled:true,listing:{imageUrls:urls},key:'private',reserve:async()=>{throw Error('must not reserve')},aiFetch:async()=>{throw Error('must not call')},onImageDiagnostic:value=>seen.push(value),imageFetch:async()=>{
    n++;
    if(n===1)return new Response(new Uint8Array(700001),{headers:{'content-type':'image/jpeg'}});
    if(n===2)return new Response('bad',{headers:{'content-type':'image/private-secret'}});
    const error=Error('private-url-and-secret');error.name='TimeoutError';throw error;
  }});
  assert.equal(result.status,'unavailable');seen.sort((a,b)=>a.index-b.index);
  assert.deepEqual(seen,[{index:1,outcome:'stream_too_large',httpStatus:200,contentType:'image/jpeg',bytesRead:700001},{index:2,outcome:'unsupported_content_type',httpStatus:200,contentType:'other'},{index:3,outcome:'timeout'}]);
  assert.doesNotMatch(JSON.stringify(seen),/private|secret|https?:/);
});
