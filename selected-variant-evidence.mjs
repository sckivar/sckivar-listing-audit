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

// A broad brand-range bullet does not make the named flavor of the selected
// item unclear. Only suppress a direct request to identify the product's
// flavor/variety when the title itself names one. A real assortment or a
// question about the mix inside an assortment must remain eligible.
export function answeredSelectedVariantQuestion(entry,content){
  if(!['partial','opportunity'].includes(entry?.status)||typeof entry.question!=='string')return false;
  const title=String(content?.title||'');
  const assortment=/\b(?:assort(?:ed|ment)|variety\s+pack|mixed\s+(?:flavou?rs?|variet(?:y|ies))|multipack\s+of\s+flavou?rs?)\b/i;
  if(assortment.test(title))return false;
  const fields=[...(content?.bullets||[]),content?.description].filter(x=>typeof x==='string');
  if(fields.some(field=>field.split(/[.!?;]+/).some(sentence=>
    /\b(?:box|package|pack|pouch)\b/i.test(sentence)&&
    /\b(?:contains?|includes?|comes?\s+with)\b/i.test(sentence)&&
    /\b(?:assort(?:ed|ment)|mixed|multiple|different|variet(?:y|ies)|flavou?rs?)\b/i.test(sentence))))return false;
  const question=entry.question;
  if(!/\b(?:what|which)\b/i.test(question)||! /\b(?:flavou?rs?|variet(?:y|ies))\b/i.test(question)||! /\b(?:includ(?:e|ed)|contain(?:s|ed)?|inside|comes?\s+(?:in|with)|(?:in|of)\s+(?:this|the|each)\s+(?:selected\s+)?(?:box|pack(?:age)?|item|product))\b/i.test(question))return false;
  if(/\b(?:mix(?:ed|ture)?|assort(?:ed|ment)|each\s+(?:individual\s+)?(?:pack|bag|pouch)|how\s+many)\b/i.test(question))return false;
  const namedFlavor=/\b(?:chocolate\s+chip|vanilla|strawberry|blueberry|raspberry|peanut\s+butter|salted\s+caramel|caramel|cinnamon|lemon|mint|coffee|mocha|banana|coconut|chocolate|apple|mango|watermelon|orange)\b/i;
  const food=/\b(?:cookies?|biscuits?|crackers?|bars?|snacks?|protein|coffee|tea|drinks?|beverages?|powders?|shakes?)\b/i;
  return namedFlavor.test(title)&&food.test(title);
}
