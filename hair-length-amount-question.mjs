// If the listing gives a size range but ties the choice to hair length without
// a captured guide, invite the seller to clarify their supported directions.
// This is a conditional editorial opportunity, not a dosage recommendation.
export function hairLengthAmountQuestion(content, semantic=[], questions=[]){
 if(!content||!Array.isArray(semantic)||!Array.isArray(questions))return null;
 const fields=[content.title,...(Array.isArray(content.bullets)?content.bullets:[]),content.description].filter(x=>typeof x==='string');
 if(!fields.some(x=>/\b(?:hair|scalp)\b/i.test(x)))return null;
 // If a length-specific mapping may already be available, avoid guessing.
 const guide=/\b(?:short|long|medium|shoulder[ -]length|chin[ -]length|mid[ -]length|waist[ -]length)\s+hair\b|\bhair\s+(?:that is\s+)?(?:short|long|medium|shoulder[ -]length)\b/i;
 if(fields.some(x=>guide.test(x)))return null;
 const duplicate=/\b(?:how much|amount|quantity|size|apply|application)\b[^.!?;\n]{0,110}\b(?:hair length|length of (?:my |your |the )?hair|short hair|long hair)\b|\b(?:hair length|length of (?:my |your |the )?hair|short hair|long hair)\b[^.!?;\n]{0,110}\b(?:how much|amount|quantity|size|apply|application)\b/i;
 if([...semantic,...questions].some(x=>['partial','opportunity','evident'].includes(x?.status)&&duplicate.test([x.question,x.issue].filter(Boolean).join(' '))))return null;
 const size='(?:pea|dime|nickel|quarter|half[ -]dollar)';
 const range=new RegExp(`\\b(?:a\\s+)?${size}\\s+(?:to|or|[-–])\\s+(?:a\\s+)?${size}[ -]size(?:d)?\\s+(?:amount|portion)\\b`,'i');
 const dependence=/\b(?:depending\s+on|based\s+on|var(?:y|ies|ying)\s+(?:by|with|depending\s+on))\s+(?:your\s+)?hair\s+length\b/i;
 for(const field of fields){
  const m=range.exec(field),d=dependence.exec(field);if(!m||!d||Math.abs(m.index-d.index)>160)continue;
  let start=Math.min(m.index,d.index), end=Math.max(m.index+m[0].length,d.index+d[0].length);
  let bridge=field.slice(start,end);if(/[.!?;\n]/.test(bridge))continue;
  // Keep a quote contiguous and balanced when a matched phrase occurs
  // inside parentheses, as in the saved Ovation listing.
  const balance=()=>((bridge.match(/\(/g)||[]).length-(bridge.match(/\)/g)||[]).length);
  if(balance()>0){const suffix=field.slice(end).match(/^\s*\)/);if(suffix){end+=suffix[0].length;bridge=field.slice(start,end);}}
  if(balance()<0){const prior=field.slice(0,start).match(/\(\s*$/);if(prior){start-=prior[0].length;bridge=field.slice(start,end);}}
  if(balance()!==0)continue;
  const prefix=field.slice(Math.max(0,start-45),start);
  if(/\b(?:not|never|do not|don't|avoid)\b[^.!?;\n]{0,30}$/i.test(prefix))continue;
  return {question:'How much should I use for my hair length?',priority:'should',status:'partial',evidence:bridge.trim(),issue:'Your directions give an amount range based on hair length. If it is not explained elsewhere, show shoppers how to choose within that range so they can follow the routine confidently.'};
 }
 return null;
}
