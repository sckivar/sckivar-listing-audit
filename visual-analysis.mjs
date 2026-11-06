// Visual analysis is invoked only after the caller reserves an AI allowance.
const hosts=new Set(['m.media-amazon.com','images-na.ssl-images-amazon.com']);
export async function loadGallery(urls,fetcher=fetch){
 const selected=[];
 for(const [sourceIndex,raw] of (Array.isArray(urls)?urls.slice(0,7):[]).entries()){
  try{const u=new URL(raw);if(u.protocol!=='https:'||!hosts.has(u.hostname)||u.port||u.username||u.password||u.search||u.hash||!/^\/images\/I\/[^/]+$/.test(u.pathname))continue;
   const res=await fetcher(u.href,{redirect:'error',signal:AbortSignal.timeout(10000)});if(!res.ok)continue;
   const type=(res.headers.get('content-type')||'').split(';')[0].toLowerCase();if(!['image/jpeg','image/png','image/webp'].includes(type))continue;
   const length=Number(res.headers.get('content-length'));if(length>1048576)continue;
   const stream=res.body?.getReader();if(!stream)continue;let n=0,parts=[];try{while(true){const {done,value}=await stream.read();if(done)break;n+=value.byteLength;if(n>1048576){await stream.cancel();parts=[];break}parts.push(value)}}finally{stream.releaseLock()}
   if(!parts.length)continue;const bytes=new Uint8Array(n);let pos=0;for(const part of parts){bytes.set(part,pos);pos+=part.length}selected.push({url:u.href,mime:type,bytes,sourceIndex});
  }catch{}
 }return selected;
}
export function validateVisualResult(value,index){
 if(!Number.isInteger(index)||index<0||index>6||!Array.isArray(value?.opportunities))throw Error('Invalid visual response');
 return value.opportunities.slice(0,3).filter(x=>typeof x?.observation==='string'&&x.observation.trim().length>=12&&x.observation.length<=240&&typeof x?.opportunity==='string'&&x.opportunity.trim().length>=12&&x.opportunity.length<=240&&!/[<>]/.test(x.observation+x.opportunity)).map(x=>({imageIndex:index,observation:x.observation.trim(),opportunity:x.opportunity.trim()}));
}export async function assessGallery({urls,binding,reserve,fetcher=fetch}){ if(!binding||typeof reserve!=='function'||!Array.isArray(urls)||!urls.length)return []; const images=await loadGallery(urls,fetcher),results=[]; for(let i=0;i<images.length;i++){if(!await reserve())break;try{results.push(...await inspectImage(binding,images[i],images[i].sourceIndex))}catch{}} return results.slice(0,7); }

export async function inspectImage(binding,image,index,timeoutMs=30000){
 if(!binding||!(image?.bytes instanceof Uint8Array)||image.bytes.length<1||image.bytes.length>1048576||!['image/jpeg','image/png','image/webp'].includes(image.mime))throw Error('Invalid image');
 let binary='';for(let i=0;i<image.bytes.length;i+=8192)binary+=String.fromCharCode(...image.bytes.subarray(i,i+8192));
 const dataUrl='data:'+image.mime+';base64,'+btoa(binary);
 const instruction='Assess this single product gallery image for clear visual opportunities. Return JSON only: {"opportunities":[{"observation":"specific visible detail","opportunity":"one concise improvement"}]}. Give at most three. Use cautious language. Do not assert sales loss, conversion rates, product claims, or that anything is absent from the entire listing. Do not invent a finding.';
 let timer;try{const result=await Promise.race([binding.run('@cf/meta/llama-3.2-11b-vision-instruct',{image:dataUrl,messages:[{role:'user',content:instruction}],max_tokens:600,temperature:0.1}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Visual analysis timed out')),timeoutMs)})]);const raw=result?.response;return validateVisualResult(typeof raw==='string'?JSON.parse(raw):raw,index)}finally{clearTimeout(timer)}
}
