// A broad mention of the brand's other products is not evidence that those
// variants are included in this selected package. Apply only to explicit
// affirmative assortment assertions, not to questions asking for clarity.
export function unsupportedVariantAssertion(entry,content){
  if(!['partial','opportunity'].includes(entry?.status)||typeof entry.issue!=='string')return false;
  const issue=entry.issue;
  const variant=/\b(?:soft[ -]baked|crunchy|crispy|chewy|graham\s+crackers?|cookies?)\b/gi;
  const normal=s=>s.toLowerCase().replace(/[-\s]+/g,' ');
  // If an issue explicitly attributes a texture to the selected title, that
  // texture must actually appear in the title, rather than just in a bullet.
  const titleReference=/\btitle\b\s+(?:(?:also|clearly|explicitly)\s+)?(?:says|states|lists|labels|shows|describes|calls|identifies|presents|names)\b([^.;:!?]{0,90})/i.exec(issue);
  if(titleReference){
    const clause=titleReference[1].split(/\b(?:while|whereas|but|yet|although)\b/i)[0];
    const words=[...clause.matchAll(variant)].map(m=>normal(m[0]));
    const title=normal(String(content?.title||''));
    // Cookies and crackers may appear as general nouns, so constrain this
    // attribution check to texture descriptors.
    const textures=words.filter(word=>['soft baked','crunchy','crispy','chewy'].includes(word));
    if(textures.some(word=>!title.includes(word)))return true;
  }
  const subject='(?:(?:this|the|each|your)\\s+)?(?:selected\\s+)?(?:product|listing|package|pack|box|order|purchase)';
  const types='(?:both|multiple|different|various|assorted|an?\\s+assortment\\s+of)';
  const inclusion='(?:contains?|includes?|provides?|offers?|comes?\\s+with)';
  const asserts=new RegExp(`\\b${subject}\\b[^.!?;]{0,45}\\b${inclusion}\\b[^.!?;]{0,55}\\b${types}\\b|\\b${types}\\b[^.!?;]{0,65}\\b(?:are|is)\\s+(?:included|provided|supplied)\\b`,'i');
  if(!asserts.test(issue))return false;
  const fields=[content?.title,...(content?.bullets||[]),content?.description].filter(x=>typeof x==='string');
  const supported=fields.some(field=>field.split(/[.!?;]+/).some(sentence=>
    /\b(?:box|package|pack|order|purchase|assortment)\b/i.test(sentence)&&
    /\b(?:contains?|includes?|comes? with|provided|supplied|assortment)\b/i.test(sentence)&&
    /\b(?:both|multiple|different|various|assorted|assortment|mix(?:ed|ture)?)\b/i.test(sentence)&&
    /\b(?:soft[ -]baked|crunchy|crispy|chewy|graham\s+crackers?|cookies?|variet(?:y|ies)|flavou?rs?)\b/i.test(sentence)));
  return !supported;
}
