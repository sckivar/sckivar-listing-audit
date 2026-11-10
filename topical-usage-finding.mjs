// A captured frequency does not establish how much topical product to apply.
// This is a conditional, product-specific clarification, never a dosage.
export function topicalUsageFinding(content, semantic, questions) {
  if (!content || !Array.isArray(semantic) || !Array.isArray(questions)) return null;
  const fields=[content.title,...(Array.isArray(content.bullets)?content.bullets:[]),content.description]
    .filter(value=>typeof value==='string');
  const all=fields.join('\n');
  const topical=/\b(?:shampoos?|conditioners?|moisturi[sz]ers?|lotions?|serums?|creams?|topical|sunscreens?|(?:hair|scalp|skin|facial)\s+(?:care|treatments?|masks?|products?))\b/i;
  const oral=/\b(?:oral(?:ly)?|ingest(?:ed|ible)?|swallow|capsules?|tablets?|gumm(?:y|ies)|medicated|drug\s+facts)\b/i;
  if(!topical.test(all) || oral.test(all)) return null;
  const explicitAmount=/\b(?:apply|use|massage|dispense|squeeze|distribute|work)\b[^.!?;\n]{0,90}\b(?:(?:\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?|one|two|three|four|five|a|an)\s*(?:pumps?|drops?|ml|millilit(?:er|re)s?|teaspoons?|tablespoons?)|(?:pea|dime|nickel|quarter)[ -]sized)\b|\b(?:pea|dime|nickel|quarter)[ -]sized\s+(?:amount|portion|drop)\b/i;
  // Some directions give a range in familiar object sizes rather than in
  // pumps or millilitres, e.g. “a quarter to half dollar size amount”.
  const familiarSizeAmount=/\b(?:pea|dime|nickel|quarter|half[ -]dollar)(?:\s+(?:to|or)\s+(?:a\s+)?(?:pea|dime|nickel|quarter|half[ -]dollar))?[ -]size(?:d)?\s+(?:amount|portion|drop)\b/i;
  const qualitativeAmount=/\b(?:apply|use|massage|dispense|squeeze|distribute|work)\b[^.!?;\n]{0,65}\b(?:(?:a\s+)?(?:small|generous|liberal|sufficient|thin|even)\s+(?:amount|layer|coat)|enough\s+(?:product|cream|serum|conditioner|shampoo)|(?:until|to)\s+(?:the\s+)?(?:hair|scalp|skin)\s+is\s+(?:fully\s+)?(?:covered|saturated))\b/i;
  const tailoredAmount=/\b(?:amount|quantity)\b[^.!?;\n]{0,55}\b(?:adjust|var(?:y|ies)|depend(?:s|ing)?)\b[^.!?;\n]{0,55}\b(?:hair|skin|length|thickness)\b|\b(?:adjust|var(?:y|ies)|depend(?:s|ing)?)\b[^.!?;\n]{0,55}\b(?:amount|quantity)\b/i;
  if(fields.some(field=>explicitAmount.test(field)||familiarSizeAmount.test(field)||qualitativeAmount.test(field)||tailoredAmount.test(field))) return null;
  const existing=[...semantic,...questions].filter(entry=>['partial','opportunity'].includes(entry?.status));
  if(semantic.filter(entry=>['partial','opportunity'].includes(entry?.status)).length>=3) return null;
  const applicationAmount=/\b(?:amount|quantity|how much|pumps?|drops?)\b[^.!?;]{0,60}\b(?:apply|appl(?:y|ied|ication)|per\s+use|each\s+use|each\s+time|per\s+application)\b|\b(?:apply|appl(?:y|ied|ication)|per\s+use|each\s+use|each\s+time|per\s+application)\b[^.!?;]{0,60}\b(?:amount|quantity|how much|pumps?|drops?)\b/i;
  if(existing.some(entry=>applicationAmount.test([entry.question,entry.issue].filter(Boolean).join(' ')))) return null;
  const target=semantic.find(entry=>entry?.id==='capability'&&['evident','insufficient'].includes(entry.status));
  if(!target) return null;
  const frequency=/\b(?:use|apply|applying|application|massage)\b[^.!?;\n]{0,65}\b(?:(?:\d+(?:\s*[-–]\s*\d+)?\s*times?|once|twice|thrice)\s*(?:per|a|each)\s*(?:day|week)|daily|weekly)\b/i;
  for(const field of fields){
    const match=frequency.exec(field);if(!match)continue;
    const before=field.slice(Math.max(0,match.index-35),match.index);
    if(/\b(?:not recommended to|do not|don't|never|avoid|not)\s*$/i.test(before))continue;
    return {target,evidence:match[0],issue:'If this is not already explained elsewhere on the page, clarify how much product to apply each time. Clear per-use guidance helps shoppers understand how to follow the stated routine.'};
  }
  return null;
}
