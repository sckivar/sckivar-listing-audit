import assert from 'node:assert/strict';
import {ANALYSIS_REVISION, compatibleResponse, hasCompletedAnalysis} from './report-compat.mjs';

const coverage = {
  semantic: {assessed: 8, applicable: 10, unknown: 2},
  questions: {assessed: 5, applicable: 10, unknown: 5},
  semanticDistinctExcerpts: 5,
  questionDistinctExcerpts: 5,
};
const valid = {
  score: 56, textScore: 70, sourceTextComplete: false,
  analysisRulesVersion: 3, analysisRevision: ANALYSIS_REVISION,
  scoreMethod: 'preliminary-80-v1', scoreCoverage: coverage,
  semantic: [{id: 'timing', issue: 'Clarify how long the product can be used.'}],
  questions: [{question: 'How is the product applied?', issue: 'Clarify the application steps.'}],
};
assert.equal(hasCompletedAnalysis(valid), true);
assert.equal(compatibleResponse({analysis: valid}, 'rules-v7', {}).status, 200);
for (const changes of [
  {semantic: []}, {questions: []}, {semantic: [], questions: []},
  {semantic: null}, {questions: null},
]) {
  const analysis = {...valid, ...changes};
  assert.equal(hasCompletedAnalysis(analysis), false, 'a missing section is not a completed assessment');
  assert.equal(compatibleResponse({analysis}, 'rules-v7', {}).status, 503, 'an incomplete report is not delivered as success');
}
console.log('Empty semantic or buyer-question sections fail closed without inventing findings.');
