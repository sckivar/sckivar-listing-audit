// A Brand Story carousel does not establish Premium product-description A+.
// Accept only recognizable Amazon premium product-description module markup.
// Rainforest's documented body is the A+ description, but captured body text
// can also include Brand Story, so keep excluding any Brand Story subtree.
// This inspects markup as text; it never renders or executes provider HTML.
export function hasPremiumAplus(plus) {
  if (!plus || typeof plus !== 'object' || plus.has_a_plus_content !== true) return false;
  const body = plus.body;
  if (typeof body !== 'string' || body.length > 150000 || /<\s*(?:script|style|template|noscript|iframe|object|embed)\b/i.test(body)) return false;
  const stack=[]; let found=false, pos=0;
  const voidTags=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  while (pos<body.length) {
    const start=body.indexOf('<',pos); if(start<0)break;
    if(body.startsWith('<!--',start)){const end=body.indexOf('-->',start+4);if(end<0)return false;pos=end+3;continue;}
    let end=start+1, quote='';
    for(;end<body.length;end++){const c=body[end];if(quote){if(c===quote)quote='';}else if(c==='"'||c==="'")quote=c;else if(c==='>')break;else if(c==='<')return false;}
    if(end===body.length||quote)return false;
    const token=body.slice(start,end+1);pos=end+1;
    const tagMatch=token.match(/^<\s*(\/?)\s*([a-z][a-z0-9:-]*)\b/i);if(!tagMatch)return false;
    const tag=tagMatch[2].toLowerCase();
    if(tagMatch[1]){const prior=stack.pop();if(!prior||prior.tag!==tag)return false;continue;}
    // Parse actual attributes rather than searching substrings: data-class,
    // data-id or text inside another attribute is not rendered class/ID.
    const attributes={}; let cursor=tagMatch[0].length;
    while(cursor<token.length-1){
      while(/\s/.test(token[cursor]||''))cursor++;
      if(cursor>=token.length-1||token[cursor]==='/')break;
      const attrName=token.slice(cursor).match(/^[^\s=/>"']+/)?.[0];if(!attrName)return false;
      cursor+=attrName.length;while(/\s/.test(token[cursor]||''))cursor++;
      let value='';
      if(token[cursor]==='='){
        cursor++;while(/\s/.test(token[cursor]||''))cursor++;
        const delimiter=token[cursor];
        if(delimiter==='"'||delimiter==="'"){const close=token.indexOf(delimiter,cursor+1);if(close<0)return false;value=token.slice(cursor+1,close);cursor=close+1;}
        else {const raw=token.slice(cursor).match(/^[^\s>]+/)?.[0];if(!raw)return false;cursor+=raw.length;}
      }
      const key=attrName.toLowerCase();if(key==='id'||key==='class'){if(Object.hasOwn(attributes,key))return false;attributes[key]=value;}
    }
    const id=attributes.id||'',classes=(attributes.class||'').split(/\s+/).filter(Boolean);
    const parent=stack.at(-1)||{};
    const brand=!!parent.brand || /(?:brand[-_]?story|aplus[-_]?brand)/i.test(id+' '+classes.join(' '));
    const product=!!parent.product || /^(?:aplus|aplus_feature_div)$/i.test(id);
    // When the provider returns a fragment without the #aplus wrapper,
    // require the additional, product-specific premium-module-N marker.
    const namedPremiumModule=classes.some(c=>/^premium-module-\d+-[a-z0-9-]+$/i.test(c));
    if(!brand&&classes.includes('aplus-module')&&classes.includes('aplus-premium')&&(product||namedPremiumModule))found=true;
    if(!voidTags.has(tag)&&!(/\/\s*>$/.test(token)))stack.push({tag,brand,product});
  }
  return found&&stack.length===0;
}
