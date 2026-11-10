// When the listing explicitly directs people with a named condition or
// treatment to a qualified professional before use, a generic question
// asking whether they can use it should not be shown as wholly unaddressed.
// Consultation is not a yes/no safety guarantee, so this returns true only
// to suppress the finding; callers must not classify it as evident.
const stop=new Set(('a an and are as at be been before can could did do does for from hair how i if in into is it its may my of on or our product products routine scalp skin should the their them therapy this to treatment treatments use used using we what when whether while with would your').split(' '));
const signal=new Set('keratin pregnancy pregnant breastfeeding lactation eczema psoriasis diabetes diabetic latex peanut peanuts dairy vegan children child toddler infant'.split(' '));
const distinctive=[/\bsensitive\b/i,/\ballerg(?:y|ies|ic|ens?)\b/i,/\bpregnan(?:cy|t)\b/i,/\b(?:breastfeed(?:ing)?|lactat(?:ion|ing))\b/i,/\bkeratin\b/i,/\bcolou?r(?:ed)?\b/i,/\bbleach(?:ed|ing)?\b/i,/\b(?:diabet(?:es|ic))\b/i];
const canonical=x=>/^pregnan/.test(x)?'pregnancy':/^(?:breastfeed|lactat)/.test(x)?'breastfeeding':/^allerg/.test(x)?'allergy':/^colou?r/.test(x)?'color':x.length>4&&x.endsWith('s')?x.slice(0,-1):x;
const words=value=>new Set((value.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(x=>x.length>=4&&!stop.has(x)).map(canonical));
export function consultationGuidanceAddresses(entry,content){
 if(!['partial','opportunity'].includes(entry?.status)||typeof entry.question!=='string'||typeof entry.evidence!=='string')return false;
 const question=entry.question,quote=entry.evidence;
 // Consultation cannot answer a request for dosage, wait time, technique,
 // ingredients, or other concrete instructions.
 if(!/\b(?:can|could|may|safe|suitable|compatible|okay|ok|appropriate)\b/i.test(question)||
    /\b(?:how\s+(?:long|often|much|many)|what\s+(?:steps?|ingredients?|amount|dose|dosage)|which\s+(?:steps?|ingredients?|amount|dose|dosage)|timeframe|duration|frequency)\b/i.test(question))return false;
 const fields=[content?.title,...(Array.isArray(content?.bullets)?content.bullets:[]),content?.description].filter(x=>typeof x==='string');
 const norm=x=>x.replace(/\s+/g,' ').trim().toLowerCase();
 if(!fields.some(field=>norm(field).includes(norm(quote))))return false;
 const authority=/\b(?:stylist|doctor|physician|dermatologist|pharmacist|healthcare (?:professional|provider)|health professional|medical professional|veterinarian|vet|qualified professional)\b/i;
 if(!authority.test(quote))return false;
 const verb='(?:consult|ask|speak\\s+(?:to|with)|talk\\s+(?:to|with)|seek\\s+(?:advice|guidance)\\s+from)';
 const negated=new RegExp(`\\b(?:do not|don't|never|no need to|not (?:necessary|required) to|need not)\\s+${verb}\\b`,'i');
 if(negated.test(quote)||/\b(?:if|when)\b[^.!?;\n]{0,35}\b(?:irritation|redness|reaction|symptoms?|side effects?)\b/i.test(quote))return false;
 const before=new RegExp(`\\b(?:for|if|when)\\s+([^.!?;\\n]{3,130}?)\\s*,?\\s*${verb}\\b`,'i').exec(quote);
 const after=new RegExp(`\\b${verb}\\b[^.!?;\\n]{0,100}\\b(?:if|when)\\s+([^.!?;\\n]{3,100})`,'i').exec(quote);
 const scope=(before?.[1]||after?.[1]||'').trim();
 if(!scope)return false;
 const pieces=question.split(/\b(?:on|with|for|after|during|while|if)\b/i);
 if(pieces.length<2)return false;
 const target=pieces.slice(1).join(' ');
 if(distinctive.some(pattern=>pattern.test(target)&&!pattern.test(scope)))return false;
 const q=words(target),s=words(scope),shared=[...q].filter(word=>s.has(word));
 return shared.length>=2||(shared.length===1&&signal.has(shared[0]));
}
