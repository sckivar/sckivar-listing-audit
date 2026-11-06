// Ordered failover; a pending collection must never be retried blindly.
export class Pending extends Error {
  constructor(message, snapshotId = null) { super(message); this.snapshotId = snapshotId; }
}export class Unavailable extends Error {}
export class FailedSnapshot extends Unavailable {}
export async function firstAvailable(order, adapters, input, reserve) {  let bestPartial = null, bestScored = null; const collectedSemantic=new Map(), collectedQuestions=new Map();
  for (const name of order) {
    const adapter=adapters[name];
    if (!adapter) continue;
    try {
      if (!await reserve(name)) { if (order === AI_ORDER) console.warn('audit-ai-skipped',name,'reservation-unavailable'); continue; }
      const value=await adapter(input); if (order === AI_ORDER && value) { const d=value.diagnostics || {}, e=d.scoreEvidence || {}; const n=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max?x:null; console.info('audit-ai-result',name,JSON.stringify({scored:Number.isInteger(value.score),semanticFindings:n(value.semantic?.length,11),questionFindings:n(value.questions?.length,10),semanticAssessed:n(e.semanticAssessed,11),questionsAssessed:n(e.questionsAssessed,10),semanticAnchors:n(e.semanticDistinctExcerpts,11),questionAnchors:n(e.questionDistinctExcerpts,10)})); }      if (value != null) {
        if (order !== AI_ORDER) return {provider:name,value}; if(Number.isInteger(value.score) && value.score >= 0 && value.score <= 100) { const sem=Math.min(3,value.semantic?.length||0), questions=Math.min(3,value.questions?.length||0), balance=Math.min(sem,questions), total=sem+questions; if(!bestScored || balance>bestScored.balance || (balance===bestScored.balance && total>bestScored.total)) bestScored = {provider:name,value,balance,total}; } for(const item of value.semantic||[]) if(item?.id&&!collectedSemantic.has(item.id)) collectedSemantic.set(item.id,item); for(const item of value.questions||[]){const key=String(item?.question||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(); if(key&&!collectedQuestions.has(key)) collectedQuestions.set(key,item);} const semanticCount=Math.min(3,value.semantic?.length||0), questionCount=Math.min(3,value.questions?.length||0); if(Number.isInteger(value.score) && semanticCount===3 && questionCount===3) return {provider:name,value};
        const quality = 2*(semanticCount+questionCount)+(Number.isInteger(value.score)?1:0);
        if (!bestPartial || quality > bestPartial.quality) bestPartial = {provider:name,value,quality};
      }
    } catch (error) {
      if (error instanceof Pending) throw error;
      if (order === AI_ORDER) console.warn('audit-ai-failure', name, /^(HTTP_[0-9]{3}|TIMEOUT|NETWORK_OR_RESPONSE)$/.test(error.message) ? error.message : 'INVALID_OR_UNAVAILABLE');
      if (!(error instanceof Unavailable)) throw error;
    }
  }  if (bestScored) return {provider:bestScored.provider,value:bestScored.value}; if (bestPartial) { const semantic=[...collectedSemantic.values()],questions=[...collectedQuestions.values()]; questions.sort((a,b)=>(a.priority==='must'?0:1)-(b.priority==='must'?0:1)); return {provider:bestPartial.provider,value:{...bestPartial.value,score:(semantic.length!==(bestPartial.value.semantic?.length||0)||questions.length!==(bestPartial.value.questions?.length||0)||semantic.some(item=>!bestPartial.value.semantic?.includes(item))||questions.some(item=>!bestPartial.value.questions?.includes(item)))?null:bestPartial.value.score,semantic:semantic.slice(0,3),semanticTotal:semantic.length,questions:questions.slice(0,3),questionsTotal:questions.length}}; }
  throw new Unavailable('No configured source is available.');
}
export const LISTING_ORDER=Object.freeze(['serpapi','brightdata','rainforest']);
export const AI_ORDER=Object.freeze(['gemini','openrouter','cloudflare']);
