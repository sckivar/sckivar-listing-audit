// A general weather-resistance claim can be useful while leaving a practical
// question about conditions unanswered. This is a conditional suggestion, not
// an assertion that a full product page or the product lacks a feature.
export function weatherClaimFinding(content, semantic, questions) {
  if (!content || !Array.isArray(semantic) || !Array.isArray(questions)) return null;
  const fields=[content.title,...(Array.isArray(content.bullets)?content.bullets:[]),content.description]
    .filter(value=>typeof value==='string');
  // Any more specific condition in captured text makes this rule unnecessary.
  if (fields.some(field=>/\b(?:rain(?:fall)?|showers?|drizzle|snow|sleet|waterproof|wind(?:y|s)?|humidity|wet|cold|heat|sun|uv|precipitation|water|frost|ice|hail|storms?|freezing|humid)\b/i.test(field))) return null;
  const existing=[...semantic,...questions].filter(entry=>['partial','opportunity'].includes(entry?.status));
  if (semantic.filter(entry=>['partial','opportunity'].includes(entry?.status)).length>=3) return null;
  if (existing.some(entry=>/\b(?:weather|rain|wet|moisture|wind|snow|waterproof|water[- ]resistan\w*|outdoor conditions?|elements)\b/i.test([entry.issue,entry.question].filter(Boolean).join(' ')))) return null;
  const target=semantic.find(entry=>entry?.id==='situation'&&['evident','insufficient'].includes(entry.status));
  if (!target) return null;
  for (const field of fields) {
    const expression=/\bweather[ -]?resistan(?:t|ce)(?:\s+[a-z-]+){0,2}\b/ig;
    let match;
    while ((match=expression.exec(field))) {
      const before=field.slice(Math.max(0,match.index-35),match.index);
      if (/\b(?:no|not|never|without|non[- ]?)\s*$/i.test(before)) continue;
      const evidence=match[0].trim();
      if(evidence.length<12) continue;
      return {target,evidence,issue:'If this is not already clear elsewhere on the page, explain the weather conditions this product is designed to handle. That helps shoppers judge whether it suits their planned use.'};
    }
  }
  return null;
}
