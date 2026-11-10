// Detect only explicit claims about the selected item's own weight. Capacity,
// shipping, individual components and alternate-variant values are not item
// weight claims. Keep the exact source text so the finding is auditable.
export function itemWeightConflict(content) {
  const fields=[content?.title,...(Array.isArray(content?.bullets)?content.bullets:[]),content?.description].filter(x=>typeof x==='string');
  const claims=[];
  const pattern=/\b(?:item[ _]weight|product[ _]weight)\s*[:\-–]\s*(\d+(?:\.\d+)?)\s*(pounds?|lbs?|ounces?|oz|kilograms?|kg|grams?|g)\b|\bweighs?\s+(?:(?:only|about|approximately)\s+)?(\d+(?:\.\d+)?)\s*(pounds?|lbs?|ounces?|oz|kilograms?|kg|grams?|g)\b/gi;
  const otherSubject=/\b(?:shipping|shipment|package|packaging|box|parcel|capacity|maximum|max(?:imum)?\s+load|battery|batteries|accessor(?:y|ies)|component|components|each\s+(?:pack|unit|item))(?:\s+weight)?\s*[:=\-]?\s*$/i;
  const variant=/\b(?:depending on (?:the )?(?:size|variant|model)|var(?:y|ies) by (?:size|variant|model)|different (?:sizes|variants|models))\b/i;
  const toGrams={pound:453.59237,pounds:453.59237,lb:453.59237,lbs:453.59237,ounce:28.349523125,ounces:28.349523125,oz:28.349523125,kilogram:1000,kilograms:1000,kg:1000,gram:1,grams:1,g:1};
  for(const field of fields){
    if(variant.test(field))continue;
    for(const match of field.matchAll(pattern)){
      const prefix=field.slice(Math.max(0,match.index-55),match.index);
      const suffix=field.slice(match.index+match[0].length,match.index+match[0].length+35);
      if(otherSubject.test(prefix)||/^\s*(?:shipping|shipped|of\s+(?:load|weight\s+capacity)|capacity|maximum\s+load)\b/i.test(suffix))continue;
      const amount=Number(match[1]||match[3]),unit=(match[2]||match[4]).toLowerCase();
      const grams=amount*toGrams[unit];
      if(!Number.isFinite(grams)||grams<=0)continue;
      let quote=match[0];
      if(quote.length<12&&field.trim().length<=150)quote=field.trim();
      if(quote.length<12)continue;
      claims.push({quote,number:amount,unit,grams,labeled:Boolean(match[1])});
    }
  }
  for(let i=0;i<claims.length;i++) for(let j=i+1;j<claims.length;j++) {
    const a=claims[i],b=claims[j];
    // Require at least one explicit item/product label. A 5% tolerance allows
    // for rounded unit conversions rather than treating them as conflicts.
    if(!(a.labeled||b.labeled)||Math.abs(a.grams-b.grams)/Math.max(a.grams,b.grams)<=0.05)continue;
    return {evidence:a.quote,issue:`The listing gives two different item weights: “${a.number} ${a.unit}” and “${b.number} ${b.unit}.” Confirm the correct weight so shoppers can assess portability with confidence.`};
  }
  return null;
}
