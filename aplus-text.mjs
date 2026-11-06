// Conservative extraction for untrusted provider HTML; never execute or render it.
// Reject ambiguous markup rather than risk including code or hidden content.
const named=Object.freeze({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '});
const decode=s=>s.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos|nbsp);/gi,(m,k)=>{if(k[0]==='#'){const n=k[1]?.toLowerCase()==='x'?parseInt(k.slice(2),16):parseInt(k.slice(1),10);return Number.isInteger(n)&&n>=32&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';}return named[k.toLowerCase()]||m;});
export function extractAplusText(body){
 if(typeof body!=='string'||!body.trim()||body.length>150000)return null;
 // Script, CSS, vector, embedded or hidden content must never enter prompts.
 if(/<\s*(?:script|style|template|noscript|svg|iframe|object|embed|form|input|textarea|select|button)\b/i.test(body)||/\b(?:hidden|aria-hidden\s*=\s*["']?true|display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(body))return null;
 let out='',i=0;
 while(i<body.length){
   if(body[i]!=='<'){let end=body.indexOf('<',i);if(end<0)end=body.length;out+=decode(body.slice(i,end))+' ';i=end;continue;}
   if(body.startsWith('<!--',i)){let end=body.indexOf('-->',i+4);if(end<0)return null;i=end+3;continue;}
   let j=i+1,quote='';for(;j<body.length;j++){let c=body[j];if(quote){if(c===quote)quote='';}else if(c==='"'||c==="'")quote=c;else if(c==='>')break;else if(c==='<')return null;}
   if(j===body.length||quote)return null;
   const token=body.slice(i,j+1);if(!/^<\s*\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s|\/?>)/.test(token))return null;
   out+=' ';i=j+1;
 }
 out=out.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
 return out.length>=10?out.slice(0,10000):null;
}
