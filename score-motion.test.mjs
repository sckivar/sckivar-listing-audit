import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const html=await readFile(new URL('./public/listing-readiness.html',import.meta.url),'utf8');
const start=html.indexOf('window.SckivarMotion='),end=html.indexOf('const semantic=[',start);
assert(start>=0&&end>start);const code=html.slice(start,end);
function setup(reduced){let scheduled;const gauge={style:{}},value={textContent:''};const section={hidden:true,isConnected:true,offsetWidth:42,classList:{add(){},remove(){}},scrollIntoView(){},querySelector:q=>q==='.gauge'?gauge:q==='.gauge-value'?value:null};const context={window:{matchMedia:()=>({matches:reduced})},performance:{now:()=>0},requestAnimationFrame:fn=>{scheduled=fn},Date,setTimeout};runInNewContext(code,context);return {section,gauge,value,motion:context.window.SckivarMotion,frame:time=>scheduled(time)};}
let t=setup(false);t.motion.reveal(t.section,68,80);t.frame(1200);assert.equal(t.value.textContent,'68');assert.match(t.gauge.style.background,/85%/,'68/80 fills 85% of the ring');
t=setup(true);t.motion.reveal(t.section,68,80);assert.equal(t.value.textContent,'68');assert.match(t.gauge.style.background,/85%/,'reduced-motion final ring still uses 80-point denominator');
t=setup(true);t.motion.reveal(t.section,55);assert.equal(t.value.textContent,'55');assert.match(t.gauge.style.background,/55%/,'saved sample keeps its independent 100-point scale');
console.log('Live score motion uses the 80-point denominator; saved sample keeps its original scale.');
