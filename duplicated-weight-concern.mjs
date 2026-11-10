// Two suggestions asking for the same package net weight do not become
// distinct just because one also mentions dimensions or count, or cites a
// different excerpt. Avoid conflating shipping, per-item and multi-pack weight.
export function samePackageWeightConcern(a,b) {
 const text=x=>[x?.question||'',x?.issue||''].join(' ').normalize('NFKC').toLowerCase();
 const x=text(a),y=text(b);
 const asksWeight=t=>/\b(?:net\s*(?:weight|wt)|(?:total|product|contents?|package|pack|bag|box)\s+(?:net\s+)?(?:weight|wt)|(?:weight|wt)\s+(?:of|per|in)\s+(?:(?:the|a|each|this)\s+)?(?:product|contents?|package|pack|bag|box)|(?:ounces?|pounds?|grams?|kilograms?)\s+of\s+\w+)\b/i.test(t);
 if(!asksWeight(x)||!asksWeight(y))return false;
 const kind=t=>/\b(?:shipping|shipment|gross|ship(?:ped|ping))\b/.test(t)?'shipping':/\b(?:serving|per\s+treat|each\s+treat|per\s+piece|per\s+unit|each\s+unit)\b/.test(t)?'unit':/\b(?:multipack|multi[- ]pack|combined|bundle)\b/.test(t)?'bundle':null;
 const aKind=kind(x),bKind=kind(y);
 return !(aKind && bKind && aKind!==bKind) && !((aKind==='shipping'||bKind==='shipping')&&aKind!==bKind) && !((aKind==='unit'||bKind==='unit')&&aKind!==bKind);
}
