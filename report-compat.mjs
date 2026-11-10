// Increment when the server assessment rules change without changing the// report's client-side shape. Existing source facts remain reusable.
import {creativeScoreDeduction} from './creative-score.mjs';
import {safeCreativeEvidence} from './creative-provenance.mjs';
export const ANALYSIS_REVISION = 39;
const knownStatuses=['evident','partial','opportunity','not_applicable','insufficient'];
const relationshipIds=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const norm = value => typeof value==='string' ? value.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase() : '';
function classifiedStatuses(analysis) {
  const sem=analysis?.assessmentStatuses?.semantic, qs=analysis?.assessmentStatuses?.questions;
  return Boolean(sem&&typeof sem==='object'&&!Array.isArray(sem)&&Object.keys(sem).length===11&&relationshipIds.every(id=>knownStatuses.includes(sem[id]))&&Array.isArray(qs)&&qs.length===10&&qs.every(x=>typeof x?.question==='string'&&x.question.trim().length>=5&&knownStatuses.includes(x.status))&&new Set(qs.map(x=>norm(x.question))).size===10);
}
// Validate score coverage before returning a customer report.
export const validCoverage = coverage => {
  if(!coverage || typeof coverage!=='object') return false;
  const group=(x,max,min)=>x&&Number.isInteger(x.assessed)&&Number.isInteger(x.applicable)&&Number.isInteger(x.unknown)&&x.assessed>=min&&x.assessed<=x.applicable&&x.applicable<=max&&x.unknown===x.applicable-x.assessed;
  const anchors=(n,assessed)=>Number.isInteger(n)&&n>=4&&n<=assessed;
  return Boolean(group(coverage.semantic,11,7)&&group(coverage.questions,10,4)&&anchors(coverage.semanticDistinctExcerpts,coverage.semantic.assessed)&&anchors(coverage.questionDistinctExcerpts,coverage.questions.assessed)&&(coverage.semantic.assessed>=8||(coverage.semanticDistinctExcerpts>=5&&coverage.questionDistinctExcerpts>=5))&&(coverage.questions.assessed>=5||(coverage.semantic.assessed>=9&&coverage.semanticDistinctExcerpts>=6))); 
};
export function hasCompletedAnalysis(analysis) {
  // An evaluated section can legitimately contain no substantiated findings.
  // Require the full classification record before accepting an empty section,
  // so truncated or malformed AI output is never mistaken for a clean result.
  const statuses=analysis?.assessmentStatuses;
  const sem=statuses?.semantic, qs=statuses?.questions;
  const classified=classifiedStatuses(analysis);
  const semEmpty=classified&&Object.values(sem).every(x=>!['partial','opportunity'].includes(x));
  const questionEmpty=classified&&qs.every(x=>!['partial','opportunity'].includes(x.status));
  const textScore=analysis?.textScore;
  const baseScore=Number.isInteger(textScore)?Math.round(textScore*0.8):null;
  const scoredTextOnly=analysis?.scoreMethod==='preliminary-80-v1' && analysis.score===baseScore;
  const scoredListing=analysis?.scoreMethod==='preliminary-listing-v2' && Number.isInteger(analysis.creativeDeduction) && analysis.creativeDeduction>0 && analysis.creativeDeduction<=16 && analysis.score===Math.max(0,baseScore-analysis.creativeDeduction);
  return Number.isInteger(analysis?.score)&&analysis.score>=0&&analysis.score<=80&&
    Number.isInteger(analysis.textScore)&&analysis.textScore>=0&&analysis.textScore<=100&&
    (scoredTextOnly||scoredListing)&&
    (analysis.textScore!==100||analysis.sourceTextComplete===true)&&
    analysis.analysisRulesVersion===3&&analysis.analysisRevision===ANALYSIS_REVISION&&
    validCoverage(analysis.scoreCoverage)&&Array.isArray(analysis.semantic)&&Array.isArray(analysis.questions)&&
    (analysis.semantic.length>0||semEmpty)&&(analysis.questions.length>0||questionEmpty)&&
    (analysis.semantic.length>0||analysis.questions.length>0);
}
// When a score cannot be supported, a single model's specific, anchored
// findings can still be useful. Never turn missing coverage into a score.
export function hasProvisionalReport(data) {
  const a=data?.analysis;
  if (!/^[A-Z0-9]{10}$/.test(data?.asin||'') || a?.score!==null ||
      a.analysisRulesVersion!==3 || a.analysisRevision!==ANALYSIS_REVISION ||
      !classifiedStatuses(a) || !Array.isArray(a.semantic) || !Array.isArray(a.questions) ||
      a.semantic.length>3 || a.questions.length>3 || a.semantic.length+a.questions.length===0) return false;
  const sem=a.assessmentStatuses.semantic, qs=a.assessmentStatuses.questions;
  const fields=[data.title,...(Array.isArray(data.bullets)?data.bullets:[]),data.description,data.supplementText].map(norm).filter(Boolean);
  const supported=item=>{
    const quote=norm(item?.evidence),issue=typeof item?.issue==='string'?item.issue.trim():'';
    return quote.length>=12 && fields.some(field=>field.includes(quote)) && issue.length>=10 && issue.length<=500 && !/[<>]/.test(issue);
  };
  const ids=new Set(),questions=new Set();
  for(const item of a.semantic){if(!relationshipIds.includes(item?.id)||ids.has(item.id)||!['partial','opportunity'].includes(sem[item.id])||!supported(item))return false;ids.add(item.id)}
  for(const item of a.questions){const question=norm(item?.question);const status=qs.find(x=>norm(x.question)===question)?.status;if(!question||questions.has(question)||!['must','should'].includes(item.priority)||!['partial','opportunity'].includes(status)||!supported(item))return false;questions.add(question)}
  return true;
}
export const hasUsableReport = data => {
  if (hasProvisionalReport(data)) return true;
  if (!hasCompletedAnalysis(data?.analysis)) return false;
  // Recompute from the source-validated observation instead of trusting a
  // cached or model-provided deduction. Unknown or unverified facts never
  // lower the score.
  if (data.analysis.scoreMethod==='preliminary-80-v1') return true;
  // Validate legacy creative-weighted reports before converting their existing
  // text score for the two-section display. No provider or AI call is needed.
  const deduction=creativeScoreDeduction(safeCreativeEvidence(data));
  return deduction>0 && data.analysis.scoreMethod==='preliminary-listing-v2' && data.analysis.creativeDeduction===deduction;
};
export const markProvisional = data => hasProvisionalReport(data)?{...data,analysis:{...data.analysis,provisional:true}}:data;
export function compatibleReport(data, version) {
  if(!hasUsableReport(data)) return {ok:false,status:503,error:'The report could not be verified. Please try again later.'};
  if(version!=='rules-v7') return {ok:false,status:409,error:'Please refresh the page to see your report.'};
  const marked=markProvisional(data);
  if(marked.analysis.provisional===true) return {ok:true,data:marked};
  const {creativeDeduction, ...analysis}=marked.analysis;
  const score=Math.round(analysis.textScore*0.8);
  return {ok:true,data:{...marked,analysis:{...analysis,score,...(Number.isInteger(analysis.candidateScore)?{candidateScore:score}:{}),scoreMethod:'preliminary-80-v1'}}};
}
export function compatibleResponse(data,version,headers) {
  const result=compatibleReport(data,version);
  return result.ok?Response.json({data:result.data},{headers}):Response.json({error:result.error},{status:result.status,headers});
}
