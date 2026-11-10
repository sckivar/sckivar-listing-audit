// A stated application schedule answers a frequency question, even when
// a model asks for an "optimal" frequency. Do not manufacture a missing answer.
export function frequencyAlreadyAnswered(entry){
 const wording=[entry?.question,entry?.issue].filter(Boolean).join(' ');
 return /\b(?:how often|application frequency|apply.{0,25}frequency)\b/i.test(wording)&&/\b(?:morning and night|morning and evening|twice (?:a |per )?day|am and pm|am\s*\/\s*pm)\b/i.test(entry?.evidence||'');
}

// A schedule is not evidence for a claim about how long benefits last.
export function scheduleUsedAsDurationEvidence(entry){
 const quote=String(entry?.evidence||'').trim();
 const scheduleOnly=/^(?:(?:apply|use)\s+)?(?:morning and (?:night|evening)|twice (?:a |per )?day|am and pm)[.!]?$/i.test(quote);
 return scheduleOnly&&/\b(?:effects?|benefits?|results?)\b[^.!?]{0,50}\blast|\bhow long\b[^.!?]{0,60}\b(?:effects?|benefits?|results?)\b/i.test([entry?.question,entry?.issue].filter(Boolean).join(' '));
}
