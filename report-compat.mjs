// Increment when the server assessment rules change without changing the// report's client-side shape. Existing source facts remain reusable.
export const ANALYSIS_REVISION = 21;
// Validate score coverage before returning a customer report.
export const validCoverage = coverage => {
  if(!coverage || typeof coverage!=='object') return false;
  const group=(x,max,min)=>x&&Number.isInteger(x.assessed)&&Number.isInteger(x.applicable)&&Number.isInteger(x.unknown)&&x.assessed>=min&&x.assessed<=x.applicable&&x.applicable<=max&&x.unknown===x.applicable-x.assessed;
  const anchors=(n,assessed)=>Number.isInteger(n)&&n>=4&&n<=assessed;
  return Boolean(group(coverage.semantic,11,7)&&group(coverage.questions,10,4)&&anchors(coverage.semanticDistinctExcerpts,coverage.semantic.assessed)&&anchors(coverage.questionDistinctExcerpts,coverage.questions.assessed)&&(coverage.semantic.assessed>=8||(coverage.semanticDistinctExcerpts>=5&&coverage.questionDistinctExcerpts>=5))&&(coverage.questions.assessed>=5||(coverage.semantic.assessed>=9&&coverage.semanticDistinctExcerpts>=6))); 
};
export function hasCompletedAnalysis(analysis) {
  return Number.isInteger(analysis?.score)&&analysis.score>=0&&analysis.score<=80&&
    Number.isInteger(analysis.textScore)&&analysis.textScore>=0&&analysis.textScore<=100&&
    analysis.score===Math.round(analysis.textScore*0.8)&&
    (analysis.textScore!==100||analysis.sourceTextComplete===true)&&
    analysis.analysisRulesVersion===3&&analysis.analysisRevision===ANALYSIS_REVISION&&analysis.scoreMethod==='preliminary-80-v1'&&
    validCoverage(analysis.scoreCoverage)&&Array.isArray(analysis.semantic)&&analysis.semantic.length>0&&
    Array.isArray(analysis.questions)&&analysis.questions.length>0;
}
export function compatibleReport(data, version) {
  const analysis=data?.analysis;
  if(!hasCompletedAnalysis(analysis)) return {ok:false,status:503,error:'The report could not be verified. Please try again later.'};
  if(version!=='rules-v6') return {ok:false,status:409,error:'Please refresh the page to see your report.'};
  return {ok:true,data};
}
export function compatibleResponse(data,version,headers) {
  const result=compatibleReport(data,version);
  return result.ok?Response.json({data:result.data},{headers}):Response.json({error:result.error},{status:result.status,headers});
}
