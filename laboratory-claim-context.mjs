// An ingredient/laboratory performance claim needs a clear bridge to a
// finished-product consumer benefit. Never infer clinical outcomes.
export function laboratoryClaimContext(content,semantic){
 if(!content||!Array.isArray(semantic))return null;
 const fields=[content.title,...(Array.isArray(content.bullets)?content.bullets:[]),content.description].filter(x=>typeof x==='string');
 const joined=fields.join(' ');
 if(!/\b(?:skin|cream|serum|moisturiz\w*)\b/i.test(joined))return null;
 if(/\b(?:human|consumer|participant|volunteer|in[- ]vivo)\b.{0,55}\b(?:study|studies|trial|test(?:ed|ing)?)\b|\b(?:clinical|consumer)\s+(?:study|trial)\b/i.test(joined))return null;
 if(/\b(?:lab(?:oratory)?|ingredient|in[- ]vitro)\b[^.!?]{0,90}\b(?:not|does not|cannot)\b[^.!?]{0,70}\b(?:predict|guarantee|represent|equivalent|clinical|visible|results?)\b/i.test(joined))return null;
 const benefit=/\b(?:fine lines?|wrinkles?|firm(?:er|ing)?|elasticity|brighten\w*)\b/i;
 if(!benefit.test(joined))return null;
 if(semantic.some(x=>['partial','opportunity'].includes(x.status)&&/\b(?:lab(?:oratory)?|ingredient|clinical|study)\b/i.test(x.issue||'')))return null;
 const target=semantic.find(x=>x.id==='capability'&&['evident','insufficient'].includes(x.status));if(!target)return null;
 for(const field of fields){
  if(!/\b(?:lab(?:oratory)?|in[- ]vitro|ELISA)\b/i.test(field)||!/\d+(?:\.\d+)?\s*%/.test(field)||!/\b(?:collagen|elastin)\b/i.test(field))continue;
  if(/\b(?:not|never|no)\s+(?:tested|shown|proven|increase|increased|lab|laboratory)/i.test(field))continue;
  const evidence=field.trim();
  if(evidence.length>900)continue;
  return {target,evidence,issue:'The laboratory result is presented as laboratory evidence, while the listing promises visible skin benefits. Clarify how that result relates to the finished product so shoppers can understand what the research supports.'};
 }
 return null;
}
