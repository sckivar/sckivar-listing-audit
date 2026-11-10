// A captured hair-breakage reduction claim may leave the expected timeframe
// unclear. This rule requests only an evidence-supported clarification; it
// never invents a result, a guarantee, or a medical claim.
export function benefitTimeframeFinding(content,semantic,questions){
 if(!content||!Array.isArray(semantic)||!Array.isArray(questions))return null;
 const fields=[content.title,...(Array.isArray(content.bullets)?content.bullets:[]),content.description].filter(x=>typeof x==='string');
 if(!fields.some(x=>/\b(?:hair|scalp)\b/i.test(x)))return null;
 const claim=/\b(?:helps?\s+(?:to\s+)?(?:reduce|minimi[sz]e|lessen)|reduces?|minimi[sz]es?|lessens?)\s+(?:the\s+)?(?:hair\s+)?(?:breakage|split[ -]?ends?)\b/i;
 // Routine frequency and leave-on time are different from the time until a
 // visible benefit; only suppress when an actual benefit timeline is stated.
 const number='(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|a|an|a\\s+few|several)';
 const duration=`${number}(?:\\s*(?:[-–]|to)\\s*${number})?\\s*(?:days?|weeks?|months?)`;
 const timing=`(?:(?:after|within|in|over|by|for)\\s+(?:as\\s+(?:little|few)\\s+as\\s+)?${duration}|${duration}\\s+(?:to|before|for))`;
 const outcome='(?:results?|improv(?:e|es|ed|ement|ements)|notice(?:able|d)?|see|visible|breakage)';
 const resultTime=new RegExp(`\\b${outcome}\\b[^.!?;\\n]{0,75}\\b${timing}\\b|\\b${timing}\\b[^.!?;\\n]{0,75}\\b${outcome}\\b`,'i');
 if(fields.some(x=>resultTime.test(x)))return null;
 const gaps=[...semantic,...questions].filter(x=>['partial','opportunity'].includes(x?.status));
 if(semantic.filter(x=>['partial','opportunity'].includes(x?.status)).length>=3)return null;
 const sameConcern=/\b(?:how\s+long|timeframe|time\s+frame|timeline|when)\b[^.!?;]{0,80}\b(?:results?|improv(?:ement|e)|benefit|breakage|changes?)\b|\b(?:results?|improv(?:ement|e)|benefit|breakage|changes?)\b[^.!?;]{0,80}\b(?:how\s+long|timeframe|time\s+frame|timeline|when)\b/i;
 if(gaps.some(x=>sameConcern.test([x.question,x.issue].filter(Boolean).join(' '))))return null;
 const target=semantic.find(x=>x?.id==='timing'&&['evident','insufficient'].includes(x.status));
 if(!target)return null;
 for(const field of fields){const match=claim.exec(field);if(!match)continue;
  const before=field.slice(Math.max(0,match.index-35),match.index);
  if(/\b(?:not|never|does not|doesn't|doesn’t|cannot|can't|not shown to|not proven to)\b[^.!?;\n]{0,30}$/i.test(before))continue;
  if(/\b(?:other|competing|competitor(?:s|'s)?|alternative)\s+(?:products?|brands?|shampoos?|treatments?)\b[^.!?;\n]{0,35}$/i.test(before))continue;
  return {target,evidence:match[0],issue:'If this is not already stated elsewhere, clarify the expected timeframe for the stated breakage-reduction benefit using evidence you can support. This helps shoppers set realistic expectations before buying.'};
 }
 return null;
}
