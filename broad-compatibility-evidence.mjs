// An explicitly named compatibility with medication or supplements does not
// establish compatibility with every other product or treatment. This
// affects only an 'evident' classification; a conditional, relevant question
// can still be shown as an opportunity when otherwise grounded.
export function unsupportedBroadCompatibility(entry) {
  if(entry?.status!=='evident'||typeof entry.question!=='string'||typeof entry.evidence!=='string')return false;
  const question=entry.question;
  if(!/\b(?:use|used|combine|combining|compatible|compatibility|safe|suitable)\b/i.test(question)||
     !/\b(?:other|additional|different|all|any)\b[^?!.;]{0,55}\b(?:products?|treatments?|therap(?:y|ies))\b/i.test(question)||
     /\b(?:consult|ask|speak (?:to|with)|seek advice)\b/i.test(question))return false;
  const evidence=entry.evidence;
  const narrow=/\b(?:medications?|medicines?|supplements?)\b/i.test(evidence);
  const broadPositive=/\b(?:safe|compatible|suitable)\b[^.!?;]{0,75}\b(?:other|additional|different|all|any)\b[^.!?;]{0,45}\b(?:products?|treatments?|therap(?:y|ies))\b/i.test(evidence);
  return narrow&&!broadPositive;
}
