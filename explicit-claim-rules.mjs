// Deterministic checks for explicit, vague measurable claims. These apply to
// any product with the claim; no ASIN names or assumed product facts are used.
export function applyExplicitClaimRules(content,out){
 const fields=[content.title,...(content.bullets||[]),content.description].filter(x=>typeof x==='string');
 const shelf=fields.flatMap(x=>x.match(/\blong[- ]shelf[- ]life\b/ig)||[])[0];
 const shelfAnswered=fields.some(x=>/\b(?:shelf[- ]life|stor(?:e|ed|age)|fresh|viab(?:le|ility))\b[^.!?\n]{0,100}\b(?:\d+|one|two|three|six|twelve)\s*(?:days?|weeks?|months?|years?)\b/i.test(x)||/\b(?:\d+|one|two|three|six|twelve)\s*(?:days?|weeks?|months?|years?)\b[^.!?\n]{0,60}\b(?:shelf[- ]life|fresh|viab(?:le|ility))\b/i.test(x));
 const germ=fields.flatMap(x=>x.match(/\bhigh\s+germination\s+rate\b/ig)||[])[0];
 const germAnswered=fields.some(x=>/germination[^.!?\n]{0,70}\d+(?:\.\d+)?\s*%|\d+(?:\.\d+)?\s*%[^.!?\n]{0,70}germination/i.test(x));
 let changed=0;
 if(shelf&&!shelfAnswered){const entry=out.semantic.find(x=>x.id==='timing');if(entry){Object.assign(entry,{status:'partial',evidence:shelf,issue:'The claim “long shelf life” does not specify a storage period. Add the tested duration and storage conditions so shoppers can judge freshness before choosing how much to buy.'});changed++;}}
 if(germ&&!germAnswered){
 const replacement=out.questions.find(x=>/germination/i.test(x.question))||(shelf&&!shelfAnswered?out.questions.find(x=>/shelf life|remain viable/i.test(x.question)):null)||out.questions.find(x=>x.status==='insufficient')||out.questions.at(-1);
 if(replacement){Object.assign(replacement,{question:'What germination percentage does the high germination claim represent?',priority:'should',status:'partial',evidence:germ,issue:'“High germination rate” gives shoppers no percentage to compare. Add the tested rate and relevant growing conditions so they can judge expected performance before choosing a pack.'});changed++;}
 }
 return changed;
}
