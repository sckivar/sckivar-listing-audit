(function(root){
'use strict';
function assess(input){
 const title=String(input.title||'').trim(), bullets=Array.isArray(input.bullets)?input.bullets.filter(x=>typeof x==='string'&&x.trim()):[];
 const text=[title,...bullets].filter(Boolean), full=text.join(' '), complete=input.textComplete===true;
 function evidence(pattern){return text.find(t=>pattern.test(t))||null}
 function check(name,pattern,why,next){const found=evidence(pattern);return {name,status:found?'Evident':complete?'Opportunity':'Not assessed',evidence:found,why,next:found?'Review this message for clarity and support.':next};}
 const semantic=[
 check('Product function',/\b(designed to|helps?|provides?|supports?|used to|made to)\b/i,'A clear purpose helps shoppers understand what the product does.','State the supported primary function plainly.'),
 check('Target audience',/\b(athletes?|runners?|adults?|children|kids|men|women|famil(?:y|ies)|pets?|bab(?:y|ies)|users?)\b/i,'Naming the intended user makes the offer easier to evaluate.','Identify the intended user where relevant and verified.'),
 check('Use situations',/\b(workouts?|training|running|sleep(?:ing)?|bedtime|gym|travel|outdoor|home|office|daily|everyday|kitchen)\b/i,'Specific contexts help shoppers picture when to use it.','Describe appropriate, verified use situations.'),
 check('Product type',/\b(?:strip|patch|tape|stand|desk|keyboard|bottle|shoe|cream|supplement|chair|table|cable|case|tool|filter|lamp|mat|bag)s?\b/i,'A recognizable product type helps shoppers identify the item.','Describe the verified product type clearly.'),
 check('Problem addressed',/\b(relief|reduce|prevent|protect|avoid|ease|support|solve|help|breath|comfort)\w*\b/i,'A clear problem and solution can help shoppers judge relevance.','Describe the specific, supported problem the product addresses.'),
 check('Capability',/\b(waterproof|reusable|adjustable|portable|compatible|durable|breathable|washable|hypoallergenic)\b/i,'Specific capabilities help buyers compare products.','Identify verified capabilities when relevant.'),
 check('Location',/\b(home|office|outdoors?|indoors?|gym|kitchen|bedroom|car|travel|workplace)\b/i,'Relevant locations help shoppers understand where a product fits.','Describe suitable locations only where meaningful and verified.'),
 check('Timing and duration',/\b(day|night|morning|evening|overnight|daily|hour|minute|season|bedtime|during)\w*\b/i,'Timing can clarify when the item is useful.','Clarify relevant timing using supported product information.'),
 check('Complementary products',/\b(includes?|included|compatible|pairs? with|works with|cleansing wipes)\b/i,'Clear contents and compatibility can answer purchase questions.','Clarify included components or verified compatibility when relevant.'),
 check('Specifications and contents',/\b\d+\s*(?:count|ct|pack|pieces?|strips?|oz|ml|inch(?:es)?|cm|g|lb)\b/i,'Quantities and dimensions help shoppers compare the offer.','Confirm quantity and relevant specifications for this variation.'),
 check('Differentiation',/\b(unlike|compared (?:with|to)|compared|versus|instead of)\b/i,'Evidence-backed differences can help shoppers compare choices.','Review supportable differentiators; avoid unsupported comparison claims.')];
 const nasal=/\bnasal|nose strips?\b/i.test(full);
 const qs=nasal?[
 ['How many strips are included?','Must answer',/\b\d+\s*(?:count|ct|strips?|pack)\b/i,'Confirm the pack count for this variation.'],
 ['Can they be worn during workouts?','Must answer',/\b(workout|training|athlet|sport|running|sweat)/i,'Verify intended workout use before adding claims.'],
 ['Can they be worn overnight?','Must answer',/\b(overnight|all.night|sleep|bedtime)\b/i,'Confirm intended duration and safety guidance.'],
 ['Are they reusable or single-use?','Must answer',/\b(single.use|disposable|reusable|reuse)\b/i,'Confirm reuse instructions with the brand.'],
 ['How should they be applied and removed?','Should answer',/\b(apply|application|remove|removal|peel)\b/i,'Verify the application and removal instructions.'],
 ['What do the cleansing wipes contain?','Should answer',/\b(alcohol.free|alcohol|wipe ingredients|wipe contains)\b/i,'Verify wipe ingredients on the packaging.'],
 ['Are they compatible with CPAP?','Should answer',/\bcpap\b/i,'Obtain verified compatibility guidance before making a claim.'],
 ['Are they suitable for sensitive skin?','Should answer',/\b(sensitive skin|hypoallergenic|latex.free)\b/i,'Confirm skin-suitability claims and limitations.'],
 ['How long should each strip be worn?','Should answer',/\b\d+\s*(hours?|hrs?|minutes?|mins?)\b/i,'Confirm recommended wear time with the brand.'],
 ['What is included besides the strips?','Should answer',/\b(includes?|included|kit contains|wipes)\b/i,'Confirm the contents of the selected variation.']
 ]:[['What is included?','Must answer',/\b(includes?|contents?|\d+\s*(?:pack|pieces?|count|ct))\b/i,'Confirm the exact items and quantity.'],['Who is this product for?','Must answer',/\b(designed for|suitable for|adults|children|athletes|runners)\b/i,'Confirm intended users and suitability.'],['How is it used?','Must answer',/\b(use|using|apply|install|setup|wear)\b/i,'Provide verified usage instructions.'],['What are the dimensions or specifications?','Should answer',/\b\d+\s*(?:inches|inch|cm|mm|oz|ml|lb|kg|g)\b/i,'Confirm relevant specifications.'],
 ['What material is it made from?','Should answer',/\b(cotton|polyester|steel|silicone|plastic|wood|leather|latex|alumini?um|glass|ceramic|nylon|wool|rubber)\b/i,'Confirm the relevant materials.' ],
 ['How many are included?','Must answer',/\b\d+\s*(?:pack|pieces?|count|ct|units?|pairs?)\b/i,'Confirm the quantity in this variation.'],
 ['What is it compatible with?','Should answer',/\b(compatible|fits|works with|universal)\b/i,'Confirm compatibility where relevant.'],
 ['How should it be cleaned or cared for?','Should answer',/\b(wash|clean|care instructions|wipe|maintenance)\w*\b/i,'Confirm care instructions where relevant.'],
 ['What are the usage limits?','Should answer',/\b(limitations?|warnings?|not suitable|only|maximum|minimum)\b/i,'Confirm any relevant limits or warnings.'],
 ['How is it set up or installed?','Should answer',/\b(install|assembly|set.?up|assemble|mount)\w*\b/i,'Confirm setup instructions if relevant.']];
 // Relevance is necessary before a missing answer becomes a client-facing issue.
 // Category-specific questions may be supplied by a verified assessment later.
 const generalRelevant=new Set([0,1,2,3,4,5]);
 const nasalRelevant=new Set([0,1,2,3,4,7,8,9]);
 const relevant=nasal?nasalRelevant:generalRelevant;
 const questions=qs.map(([name,priority,pattern,next],index)=>{
   const result=check(name,pattern,'A clear answer reduces uncertainty before purchase.',next);
   if(result.status==='Opportunity'&&!relevant.has(index))result.status='Not assessed';
   return {...result,priority};
 });
 const count=Number.isInteger(input.imageCount)&&input.imageCount>=0?input.imageCount:null;
 // Generic page videos can include customer reviews; they are not proof of
 // the listing-gallery video/play button. This also protects older caches.
 const videoCount=input.videoCountScope==='product_gallery'&&Number.isInteger(input.videoCount)&&input.videoCount>=0?input.videoCount:null;
 // Carousel alone is insufficient: Brand Story also uses carousels. Classify
 // only structured product-description modules, never gallery or brand-story modules.
 const modules=Array.isArray(input.aPlusModules)?input.aPlusModules.filter(m=>m&&m.scope==='product_description'):[];
 const premiumKinds=new Set(['premium_carousel','premium_hotspot','premium_video','premium_qa','premium_comparison']);
 const basicKinds=new Set(['basic_image_text','basic_text','basic_image','basic_comparison']);
 const premium=modules.some(m=>premiumKinds.has(m.kind));
 const basic=modules.length>0 && input.aPlusModulesComplete===true && modules.every(m=>basicKinds.has(m.kind));
 const moduleType=premium?'premium':basic?'basic':null;
 const declaredType=['premium','basic'].includes(input.aPlusType)?input.aPlusType:null;
 // Even an incomplete module list proves some A+ is present; completeness is
 // only needed to classify it as Basic. Conflicting evidence must not produce
 // a false claim that the listing has no A+ content.
 const contradictory=(moduleType&&declaredType&&moduleType!==declaredType)||(input.aPlus===false&&(modules.some(m=>premiumKinds.has(m.kind)||basicKinds.has(m.kind))||declaredType));
 const plusType=contradictory?'unknown':(moduleType||declaredType||'unknown');
 const plusPresent=contradictory?null:input.aPlus;
 const upgrade=plusType==='basic'?'Consider upgrading Basic A+ to Premium A+':null;
 const imageOpportunity=count===null||count>=7?null:input.imageCountComplete===true?`${7-count} more ${7-count===1?'image':'images'} missing against the seven-image benchmark`:count>0?`${count} product ${count===1?'image was':'images were'} found in the available listing data. More images could answer buyer questions.`:null;
 // Presence alone says nothing about the quality of existing A+ content.
 // Only flag a verifiable absence or a known Basic-to-Premium upgrade.
 const visual={images:imageOpportunity,brandStory:input.brandStory===false?'Your listing is missing a Brand Story. Introduce the people, purpose, and values behind your brand to help shoppers connect with it beyond the product.':null,aPlus:plusType==='basic'?upgrade:plusPresent===false?'Adding A+ Content can help shoppers understand your product’s benefits.':null,video:videoCount===0?'A listing video is missing from the product gallery. A short demonstration can help shoppers understand how the product works before they buy.':null};
 // A long title is a writing opportunity even when its Amazon category is
 // unknown. Do not describe 75 characters as a universal policy limit.
 const eligible=input.marketplace==='US' && input.category==='non-media' && input.categoryVerified===true;
 const titleLength=[...title].length, showTitleWarning=Boolean(title&&input.marketplace==='US'&&titleLength>75);
 const titleMessage=showTitleWarning?(eligible
   ? `Your title has ${titleLength} characters. Review it against Amazon’s current title guidance for your category and keep the most useful product details easy to find.`
   : `Your title has ${titleLength} characters. Consider shortening it so shoppers can understand the product at a glance. Check Amazon’s title requirements for your category before making changes.`):null;
 const policy={titleLength,showTitleWarning,titleMessage,status:!title?'Not assessed':showTitleWarning?'Review title length':!eligible?'Category or marketplace requires review':'Within 75-character guideline',highlight:typeof input.itemHighlights!=='string'?'Item Highlights not assessed':input.itemHighlights.trim()?'Item Highlights supplied':'Item Highlights absent in supplied data'};
 const opportunities=items=>items.filter(x=>x.status==='Opportunity');
 const ranked=items=>opportunities(items).slice(0,3);
 const videoEvidence=videoCount===0?{text:'Amazon reports that product detail pages with a first shoppable video saw an average 24% increase in sales compared with pages without videos; outcomes vary.',url:'https://sell.amazon.com/blog/amazon-product-video'}:null;
 const aPlusEvidence=upgrade?{text:'Amazon says well-implemented Premium A+ Content can increase sales by up to 20%; results vary.',url:'https://sell.amazon.com/tools/a-content'}:null;
 return {policy,semantic,questions,report:{semantic:ranked(semantic),questions:ranked(questions),semanticTotal:opportunities(semantic).length,questionsTotal:opportunities(questions).length},visual,aPlusType:plusType,aPlusEvidence,videoEvidence,scope:'Preliminary text checks only. Evidence is not a verified COSMO, Rufus or Amazon ranking score.'};
}
root.SckivarAssessment={assess};
})(typeof globalThis!=='undefined'?globalThis:this);
