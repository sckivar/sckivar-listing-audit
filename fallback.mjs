// Shared ordered failover for injected source and AI adapters. A pending job
// must never be retried or bypassed: it may already have consumed a credit.
export class Pending extends Error {
  constructor(message, snapshotId = null) { super(message); this.snapshotId = snapshotId; }
}
export class Unavailable extends Error {}
export class FailedSnapshot extends Unavailable {}
export async function firstAvailable(order, adapters, input, reserve, {hedgeMs=8000}={}) {
  let bestPartial=null, bestScored=null, lastAiFailure=null;
  const limitFindings=value=>({...value,semantic:(value.semantic||[]).slice(0,3),questions:(value.questions||[]).slice(0,3)});
  const collectedSemantic = new Map(), collectedQuestions = new Map();
  // Product sources remain strictly sequential: hedging only applies to AI.
  const invoke = async name => {
    if (!adapters[name] || !await reserve(name)) return {skipped:true};
    return {value:await adapters[name](input)};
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
    let next=0, timer;
    const startNext=()=>{if(next<order.length){const name=order[next++];pending.set(name,settled(name));}};
    const schedule=()=>new Promise(resolve=>{timer=setTimeout(()=>resolve({hedge:true}),Math.max(0,hedgeMs));});
    startNext();
    try {
      while(pending.size){
        const contenders=[...pending.values()];
        if(next<order.length)contenders.push(schedule());
        const outcome=await Promise.race(contenders);
        clearTimeout(timer);
        if(outcome.hedge){startNext();continue;}
        pending.delete(outcome.name);
        yield outcome;
        if(!pending.size)startNext();
      }
    } finally {clearTimeout(timer)}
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
        for (const item of value.semantic || []) if (item?.id && !collectedSemantic.has(item.id)) collectedSemantic.set(item.id,item);
        for (const item of value.questions || []) {
          const key=String(item?.question || '').trim().toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
          if (key && !collectedQuestions.has(key)) collectedQuestions.set(key,item);
        }
        const semanticCount=Math.min(3,value.semantic?.length||0), questionCount=Math.min(3,value.questions?.length||0);
        const validScore=Number.isInteger(value.score)&&value.score>=0&&value.score<=100;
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
    // A fully scored primary assessment may have no actionable finding in
    // one section. Separately validated suggestions from another model can
    // fill that section; the score remains the primary assessment's score.
    const issueKey=item=>String(item?.issue||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const questionKey=item=>String(item?.question||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const mergeDistinct=(primary,extras,key,excluded=new Set())=>{
      const result=[], seen=new Set(), issues=new Set(excluded);
      for(const item of [...primary,...extras]) {
        const identity=key(item), issue=issueKey(item);
        if(!identity || !issue || seen.has(identity) || issues.has(issue)) continue;
        seen.add(identity); issues.add(issue); result.push(item);
      }
      return result;
    };
    // A backup's finding must not contradict a check the scored assessment
    // already found evident. Treat such disagreement as uncertainty.
    const evidentQuestions=new Set((base.assessmentStatuses?.questions||[]).filter(x=>x.status==='evident'||x.status==='not_applicable').map(questionKey));
    const questionExtras=[...collectedQuestions.values()].filter(item=>!evidentQuestions.has(questionKey(item))).sort((a,b)=>(a.priority==='must'?0:1)-(b.priority==='must'?0:1));
    const semanticExtras=[...collectedSemantic.values()].filter(item=>!['evident','not_applicable'].includes(base.assessmentStatuses?.semantic?.[item.id]));
    const questions=mergeDistinct(base.questions||[],questionExtras,questionKey);
    const semantic=mergeDistinct(base.semantic||[],semanticExtras,item=>item?.id,new Set(questions.slice(0,3).map(issueKey).filter(Boolean)));
    const semanticAdded=semantic.slice(0,3).some(item=>!(base.semantic||[]).includes(item));
    const questionAdded=questions.slice(0,3).some(item=>!(base.questions||[]).includes(item));
    return {provider:bestScored.provider,value:limitFindings({...base,semantic,questions,supplementalSuggestions:semanticAdded||questionAdded,semanticTotal:semanticAdded?semantic.length:base.semanticTotal,questionsTotal:questionAdded?questions.length:base.questionsTotal})};
  }
  if (bestPartial) {
    const dedupeIssues=items=>{const seen=new Set();return items.filter(item=>{const key=String(item.issue||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();if(!key)return true;if(seen.has(key))return false;seen.add(key);return true})};
    const semantic=dedupeIssues([...collectedSemantic.values()]), questions=dedupeIssues([...collectedQuestions.values()].sort((a,b)=>(a.priority==='must'?0:1)-(b.priority==='must'?0:1)));
    // A score belongs to one model's complete assessment. Combining extra
    // findings from other models changes the displayed evidence, so that
    // model's score cannot represent the combined report.
    const combined=semantic.length!==(bestPartial.value.semantic?.length||0)||questions.length!==(bestPartial.value.questions?.length||0)||semantic.some(item=>!bestPartial.value.semantic?.includes(item))||questions.some(item=>!bestPartial.value.questions?.includes(item));
    // A single provider may have assessed more findings than it returned for
    // display. Preserve its verified total; mixed-provider totals are only
    // the distinct findings actually available for the merge.
    const semanticTotal=!combined&&Number.isInteger(bestPartial.value.semanticTotal)?bestPartial.value.semanticTotal:semantic.length;
    const questionsTotal=!combined&&Number.isInteger(bestPartial.value.questionsTotal)?bestPartial.value.questionsTotal:questions.length;
    return {provider:bestPartial.provider,value:{...bestPartial.value,score:combined?null:bestPartial.value.score,semantic:semantic.slice(0,3),semanticTotal,questions:questions.slice(0,3),questionsTotal}};
  }
  throw new Unavailable(order === AI_ORDER && lastAiFailure ? lastAiFailure : 'No configured source is available.');
}
export const LISTING_ORDER=Object.freeze(['serpapi','brightdata','rainforest']);
export const AI_ORDER=Object.freeze(['openai','gemini','openrouter','cloudflare']);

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
