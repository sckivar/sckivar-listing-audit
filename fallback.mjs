// Shared ordered failover for injected source and AI adapters. A pending job
// must never be retried or bypassed: it may already have consumed a credit.
export class Pending extends Error {
  constructor(message, snapshotId = null) { super(message); this.snapshotId = snapshotId; }
}
export class Unavailable extends Error {}
export class FailedSnapshot extends Unavailable {}
export async function firstAvailable(order, adapters, input, reserve, {hedgeMs=8000, improvementMs=8000, isUsable=null}={}) {
  let bestPartial=null, bestScored=null, lastAiFailure=null, stopped=false;
  let improvementDeadline=null;
  const limitFindings=value=>({...value,semantic:(value.semantic||[]).slice(0,3),questions:(value.questions||[]).slice(0,3)});
  // Product sources remain strictly sequential: hedging only applies to AI.
  const invoke = async name => {
    if (!adapters[name]) return {skipped:true};
    for (let attempt=0; ; attempt++) {
      // A retry is a new billable request: reserve it separately, and avoid
      // making late calls once a concurrently running backup has succeeded.
      if (stopped || !await reserve(name) || stopped) return {skipped:true};
      try { return {value:await adapters[name](input)}; }
      catch (error) {
        if (stopped || order!==AI_ORDER || name!=='gemini' || attempt!==0 || error?.message!=='HTTP_503') throw error;
      }
    }
  };
  const settled = name => invoke(name).then(result=>({name,result}), error=>({name,error}));
  async function* attempts() {
    if (order !== AI_ORDER) {
      for (const name of order) yield await settled(name);
      return;
    }
    // Prefer each provider in order. Start only the next backup if the
    // current attempt is slow or has completed without an adequate report.
    // This avoids spending on both backups when the first one is sufficient.
    const pending=new Map();
    let next=0, hedgeTimer, improvementTimer;
    const startNext=()=>{if(next<order.length){const name=order[next++];pending.set(name,settled(name));}};
    const clearTimers=()=>{clearTimeout(hedgeTimer);clearTimeout(improvementTimer)};
    startNext();
    try {
      while(pending.size){
        if(improvementDeadline!==null && Date.now()>=improvementDeadline)break;
        const contenders=[...pending.values()];
        if(next<order.length && (improvementDeadline===null || Date.now()+Math.max(0,hedgeMs)<improvementDeadline)) contenders.push(new Promise(resolve=>{hedgeTimer=setTimeout(()=>resolve({hedge:true}),Math.max(0,hedgeMs))}));
        if(improvementDeadline!==null)contenders.push(new Promise(resolve=>{improvementTimer=setTimeout(()=>resolve({improvementEnded:true}),Math.max(0,improvementDeadline-Date.now()))}));
        const outcome=await Promise.race(contenders);
        clearTimers();
        if(outcome.improvementEnded)break;
        if(outcome.hedge){startNext();continue;}
        pending.delete(outcome.name);
        yield outcome;
        if(!pending.size && (improvementDeadline===null || Date.now()<improvementDeadline))startNext();
      }
    } finally {stopped=true;clearTimers()}
  }
  for await (const outcome of attempts()) {
    const name=outcome.name;
    try {
      const response=outcome;
      if (response.error) throw response.error;
      if (response.result.skipped) {
        if (order === AI_ORDER) console.info('audit-ai-skipped',name,'ALLOWANCE_UNAVAILABLE');
        continue;
      }
      let value=response.result.value;
      if (value != null) {
        if (order !== AI_ORDER) return {provider:name,value};
        if (!Number.isInteger(value.score)||value.score<0||value.score>100) value={...value,score:null};
        if (value.score===null && Number.isInteger(value.candidateScore) && value.candidateScore>=0 && value.candidateScore<=80 && value.scoreCoverage) value={...value,score:value.candidateScore};
        // Log aggregate validation only. Never log prompts, listing text,
        // evidence, identities, credentials, or the provider response body.
        const diagnostics=value.diagnostics;
        const count=(number,max)=>Number.isInteger(number)&&number>=0&&number<=max?number:null;
        const evidence=diagnostics?.scoreEvidence;
        const statusCounts=(group,max)=>{
          if(!group||typeof group!=='object')return null;
          return Object.fromEntries(['evident','partial','opportunity','not_applicable','insufficient'].map(key=>[key,count(group[key],max)]));
        };
        console.info('audit-ai-result',name,JSON.stringify({
          scored:Number.isInteger(value.score),
          semanticFindings:count(value.semantic?.length,11),questionFindings:count(value.questions?.length,10),
          semanticAssessed:count(evidence?.semanticAssessed,11),questionsAssessed:count(evidence?.questionsAssessed,10),
          semanticAnchors:count(evidence?.semanticDistinctExcerpts,11),questionAnchors:count(evidence?.questionDistinctExcerpts,10),
          invalidEvidence:count(diagnostics?.rejected?.invalidEvidence,21),invalidIssue:count(diagnostics?.rejected?.invalidIssue,21),broadOmission:count(diagnostics?.rejected?.broadOmission,21),
          semanticBefore:statusCounts(diagnostics?.before?.semantic,11),semanticAfter:statusCounts(diagnostics?.after?.semantic,11),
          questionsBefore:statusCounts(diagnostics?.before?.questions,10),questionsAfter:statusCounts(diagnostics?.after?.questions,10),
          derivedSemantic:count(diagnostics?.findings?.derivedSemantic,1),semanticAccepted:count(diagnostics?.findings?.semanticAccepted,11),semanticAfterDedup:count(diagnostics?.findings?.semanticAfterDedup,11),
          questionsAccepted:count(diagnostics?.findings?.questionsAccepted,10),questionsAfterDedup:count(diagnostics?.findings?.questionsAfterDedup,10)
        }));
        const semanticCount=Math.min(3,value.semantic?.length||0), questionCount=Math.min(3,value.questions?.length||0);
        let validScore=Number.isInteger(value.score)&&value.score>=0&&value.score<=100;
        // An optional caller-supplied gate validates the complete result
        // against the input and current report rules, not merely the score.
        if(validScore && typeof isUsable==='function') {
          try { validScore=isUsable(value)===true; } catch { validScore=false; }
        }
        if(validScore && semanticCount===3 && questionCount===3) return {provider:name,value:limitFindings(value)};
        const quality = 2*(semanticCount+questionCount)+(Number.isInteger(value.score)?1:0);
        // A score applies to this provider's own complete, validated
        // assessment. Prefer the best such report to a mixture of findings
        // from different providers, which cannot substantiate one score.
        // Prefer coverage of both sections to a longer report with no
        // findings in one section. Counts reflect only findings already
        // accepted by each adapter's evidence validation. Do not move
        // findings between providers: the score remains paired with its
        // originating assessment, and fewer findings is always valid.
        const scoredBalance=Math.min(semanticCount,questionCount);
        const scoredTotal=semanticCount+questionCount;
        if(validScore && (!bestScored || scoredBalance>bestScored.balance ||
          (scoredBalance===bestScored.balance && (scoredTotal>bestScored.total || (scoredTotal===bestScored.total && semanticCount>bestScored.semanticCount))))) {
          bestScored={provider:name,value,balance:scoredBalance,total:scoredTotal,semanticCount};
          if(typeof isUsable==='function' && improvementDeadline===null && scoredBalance>0) improvementDeadline=Date.now()+Math.max(0,improvementMs);
        }
        if (!bestPartial || quality > bestPartial.quality) bestPartial = {provider:name,value,quality};
      }
    } catch (error) {
      if (error instanceof Pending) throw error;
      if (order === AI_ORDER && /^(HTTP_[0-9]{3}|TIMEOUT|NETWORK_OR_RESPONSE|BAD_JSON|INVALID_ANALYSIS|CHECK_TYPE_ERROR|CHECK_ERROR)$/.test(error.message)) lastAiFailure=error.message;
      if (order === AI_ORDER) console.warn('audit-ai-failure', name, /^(HTTP_[0-9]{3}|TIMEOUT|NETWORK_OR_RESPONSE|BAD_JSON|INVALID_ANALYSIS|CHECK_TYPE_ERROR|CHECK_ERROR)$/.test(error.message) ? error.message : 'UNAVAILABLE');
      if (!(error instanceof Unavailable)) throw error;
    }
  }
  if (bestScored) {
    const base=bestScored.value;
    // A different model can phrase the same question differently and reach a
    // contradictory conclusion. Keep every displayed finding paired with the
    // assessment that produced the score; never splice in backup suggestions.
    return {provider:bestScored.provider,value:limitFindings({...base,supplementalSuggestions:false})};
  }
  if (bestPartial) {
    // Keep findings and classification from the same model, including for an
    // unscored report. Different models can make conflicting assessments.
    return {provider:bestPartial.provider,value:limitFindings({...bestPartial.value,score:null,supplementalSuggestions:false})};
  }
  throw new Unavailable(order === AI_ORDER && lastAiFailure ? lastAiFailure : 'No configured source is available.');
}
export const LISTING_ORDER=Object.freeze(['serpapi','brightdata','rainforest']);
export const AI_ORDER=Object.freeze(['gemini','gemini_lite','openrouter','cloudflare']);

// Prefer a complete, evidence-backed assessment, while retaining the best
// partial result if every available provider returns limited coverage.
export async function bestAnalysis(order, adapters, input, reserve) {
  let best=null;
  for (const name of order) {
    if (!adapters[name] || !await reserve(name)) continue;
    try {
      const value=await adapters[name](input);
      if (!value) continue;
      const quality=(Number.isInteger(value.score)?100:0)+(value.semantic?.length||0)+(value.questions?.length||0);
      if (!best || quality>best.quality) best={provider:name,value,quality};
      if (Number.isInteger(value.score)) break;
    } catch (error) {
      if (error instanceof Pending) throw error;
      if (!(error instanceof Unavailable)) throw error;
    }
  }
  if (!best) throw new Unavailable('No configured analysis is available.');
  return {provider:best.provider,value:best.value};
}
