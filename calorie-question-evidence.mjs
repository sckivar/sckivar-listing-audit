// A package-size excerpt alone is not evidence of nutrition information. A
// compound question also must not make weight look unresolved when its issue
// discusses only calories: reject it rather than manufacturing a rewrite.
export function unsupportedCalorieQuestion(entry, fields=[]){
 if(!entry||!['partial','opportunity'].includes(entry.status))return false;
 const question=typeof entry.question==='string'?entry.question:'';
 const issue=typeof entry.issue==='string'?entry.issue:'';
 const evidence=typeof entry.evidence==='string'?entry.evidence:'';
 const calories=/\b(?:calor(?:ie|ies|ic)|nutrition(?:al)?(?:\s+(?:facts|information|breakdown|label))?|energy\s+(?:value|content))\b/i;
 const weight=/\b(?:net\s+)?(?:weight|wt\.?|ounces?|pounds?|grams?|kilograms?)\b/i;
 if(calories.test(question)&&weight.test(question)&&calories.test(issue)&&!weight.test(issue))return true;
 if((calories.test(question)||calories.test(issue))&&!calories.test(evidence))return true;
 // Avoid presenting an answered package size as unresolved when a combined
 // question also asks about calories. Restrict this to explicit per-pack
 // weights or the common "N packs, X oz" title notation.
 const packWeight=/\b(?:\d+\s*(?:packs?|bags?|pouches?|packets?)\s*[,;–-]\s*\d+(?:\.\d+)?\s*(?:oz|ounces?|g|grams?|lb|lbs|pounds?|kg)\b|\d+(?:\.\d+)?\s*(?:oz|ounces?|g|grams?|lb|lbs|pounds?|kg)\s*(?:per|each)\s*(?:pack|bag|pouch|packet)\b)/i;
 return calories.test(question)&&weight.test(question)&&fields.some(field=>typeof field==='string'&&packWeight.test(field));
}
