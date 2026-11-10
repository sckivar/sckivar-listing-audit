import {Unavailable, Pending, FailedSnapshot} from './fallback.mjs';
import {extractAplusText} from './aplus-text.mjs';
import {aplusTier} from './premium-aplus-evidence.mjs';

// These adapters are not wired to public traffic. Callers must reserve a
// provider credit atomically and enforce the monthly limit before each call.
const validate = (item, asin) => {
  if (!item || typeof item.title !== 'string' || !item.title.trim()) throw new Unavailable();
  if (item.asin && String(item.asin).toUpperCase() !== asin) throw new Unavailable();
};
// A requested delivery ZIP is not proof the provider applied it. Keep the
// verified source location unknown unless a response independently confirms it.
const normalized = (asin, item) => ({asin, marketplace:'US', requestedPostalCode:'10001', postalCode:null, textComplete:false, ...item});
// Limit how long a stalled lookup can hold the request. The caller already
// reserved its allowance, so a timeout is never treated as a free request.
const getResponse = async (fetcher, url, timeoutMs = 15000) => { try { return await fetcher(url,{signal:AbortSignal.timeout(timeoutMs)}); } catch { throw new Unavailable(); } };
const parseResponse = async res => { try { return await res.json(); } catch { throw new Unavailable('Malformed provider response'); } };
const serpDescription = (data, item, asin) => {
  const parts=[];
  const add = value => { if (typeof value === 'string' && value.trim()) parts.push(value.trim()); };
  if(Array.isArray(data.item_ingredients)) for(const value of data.item_ingredients) add(value); if(Array.isArray(data.important_information)) for(const section of data.important_information) { if(!section || typeof section!=='object' || typeof section.text!=='string') continue; add(typeof section.title==='string' ? section.title+': '+section.text : section.text); } if(data.item_specifications && typeof data.item_specifications==='object' && !Array.isArray(data.item_specifications)) for(const [label,value] of Object.entries(data.item_specifications)) { const scalar=typeof value==='string'||(typeof value==='number'&&Number.isFinite(value))?String(value):null; const array=Array.isArray(value)?value.filter(v=>typeof v==='string'||(typeof v==='number'&&Number.isFinite(v))).map(String).join(', '):null; if(scalar||array)add(label+': '+(scalar||array)); } if(Array.isArray(data.product_features)) for(const section of data.product_features){ if(!section || typeof section!=='object') continue; add(section.title); add(section.text); add(section.description); if(Array.isArray(section.features)) for(const feature of section.features){if(typeof feature==='string'){add(feature);continue;} if(!feature || typeof feature!=='object') continue; add(feature.title); if(Array.isArray(feature.values)) for(const value of feature.values) add(value);}} add(item.description);
  if (Array.isArray(data.product_description)) for (const section of data.product_description) {
    if (!section || typeof section !== 'object') continue;
    add(section.title); add(section.text);
    if (Array.isArray(section.features)) for (const feature of section.features) { if(typeof feature==='string') add(feature); else {add(feature?.title); add(feature?.text);} }
    // These are listing-description fields in SerpApi's product response.
    // Keep their text with the original listing so the assessment does not
    // call an answered question a gap. Never flatten comparison rows here:
    // those rows may describe different ASINs, not the requested product.
    if (Array.isArray(section.highlights)) for (const highlight of section.highlights) add(highlight);
    const interactive = section.interactive;
    if (interactive && typeof interactive === 'object' && !Array.isArray(interactive)) {
      const texts = Array.isArray(interactive.texts) ? interactive.texts : [interactive.texts];
      for (const text of texts) if (text && typeof text === 'object' && !Array.isArray(text)) { add(text.title); add(text.text); }
    }
  }
  // Product Details is a separate, category-dependent SerpApi object. Its
  // specifications can answer questions that are absent from the bullets.
  // Only retain product facts, not seller, ranking or customer-review data;
  // reject the whole object if it identifies a different variation.
  const details=data.product_details;
  const detailFields=['product_dimensions','item_dimensions','item_weight','units','unit_count','number_of_items','package_quantity','item_form','material','material_type','material_type_free','material_features','product_benefits','active_ingredients','scent_name','skin_type','age_range_description','recommended_uses_for_product','specific_uses_for_product','included_components','size','color','capacity','voltage','power_source','is_dishwasher_safe'];
  if(details && typeof details==='object' && !Array.isArray(details) && (details.asin==null || (typeof details.asin==='string' && details.asin.toUpperCase()===asin))) {
    for(const field of detailFields) {
      const value=details[field];
      if(typeof value==='string' && value.trim()) add(field.replaceAll('_',' ')+': '+value.trim().slice(0,1000));
      else if(typeof value==='number' && Number.isFinite(value)) add(field.replaceAll('_',' ')+': '+String(value));
    }
  }
  return [...new Set(parts)].join('\n').slice(0,12000) || null;
};
export function serpApi(key, fetcher=fetch, timeoutMs=15000) {
  return async ({asin}) => {
    const url=new URL('https://serpapi.com/search.json');
    for (const [k,v] of Object.entries({engine:'amazon_product',amazon_domain:'amazon.com',asin,delivery_zip:'10001',api_key:key})) url.searchParams.set(k,v);
    const res=await getResponse(fetcher,url,timeoutMs); if (!res.ok) throw new Unavailable();
    const data=await parseResponse(res), item=data?.product_results; if(data?.error) throw new Unavailable(); validate(item,asin);
    // Amazon serves the same image at multiple sizes. Count its image ID once,
    // and do not infer an image count if any returned URL cannot be identified.
    const rawImages=Array.isArray(item.thumbnails)?item.thumbnails:[];
    const ids=rawImages.map(link=>{
      if(typeof link!=='string') return null;
      try { const u=new URL(link); if(u.protocol!=='https:'||!['m.media-amazon.com','images-na.ssl-images-amazon.com'].includes(u.hostname)) return null;
        const name=u.pathname.match(/\/images\/I\/([^/]+)/)?.[1];
        return name ? decodeURIComponent(name).split('._')[0].replace(/\.(?:jpe?g|png|webp)$/i,'') : null;
      } catch { return null; }
    });
    const imageCount=ids.length && ids.every(Boolean) ? new Set(ids).size : null; const imageUrls=ids.length && ids.every(Boolean) ? rawImages.filter((link,i)=>{const u=new URL(link); return ids.indexOf(ids[i])===i && !u.username && !u.password && !u.port && !u.search && !u.hash;}).slice(0,7) : [];
    const rawBrand=typeof item.brand==='object'?item.brand?.name:item.brand;
    const brand=typeof rawBrand==='string'?rawBrand.replace(/^\s*brand\s*:\s*/i,'').replace(/^\s*visit the\s+(.+?)\s+store\s*$/i,'$1').trim():null;
    // A+ and Brand Story can both contain images from the same Amazon media
    // path. A URL without a verified module scope does not establish either.
    const videoCount=Array.isArray(data.videos)&&data.videos.length>0?data.videos.length:null;
    return normalized(asin,{title:item.title,brand,description:serpDescription(data,item,asin),bullets:Array.isArray(data.about_item)?data.about_item.filter(x=>typeof x==='string'):[],imageCount,imageCountComplete:false,imageUrls,aPlus:null,brandStory:null,videoCount});
  };
}
// Rainforest documents main_image separately from its other images. Only
// count the returned images only when the array and count agree and every
// image has an ID. Agreement proves internal consistency, not that the
// provider returned the complete live gallery, so do not infer absence.
const rainforestImageCount = item => {
 const images=item.images, count=item.images_count, main=item.main_image?.link;
 if (!Array.isArray(images) || !Number.isInteger(count) || count<0 || images.length!==count || typeof main!=='string') return null;
 const imageId = link => {
  if (typeof link!=='string') return null;
  try { const u=new URL(link); if(u.protocol!=='https:' || !['m.media-amazon.com','images-na.ssl-images-amazon.com'].includes(u.hostname) || u.port || u.username || u.password || u.search || u.hash) return null; const part=u.pathname.match(/\/images\/I\/([^/]+)$/)?.[1]; return part ? decodeURIComponent(part).split('._')[0].replace(/\.(?:jpe?g|png|webp)$/i,'') : null; } catch { return null; }
 };
 const ids=[main,...images.map(image=>image?.link)].map(imageId);
 return ids.some(id=>!id) ? null : new Set(ids).size;
};
const rainforestBrandStory = plus => {
 const story=plus?.brand_story;
 const text=value=>typeof value==='string'&&value.trim().length>=10&&!/^(?:unknown|none|n\/?a|not available|null|undefined)$/i.test(value.trim());
 const media=value=>{try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='m.media-amazon.com'&&/^\/images\/S\/aplus-media/i.test(u.pathname)}catch{return false}};
 const positive=!!story&&typeof story==='object'&&!Array.isArray(story)&&(media(story.hero_image)||media(story.brand_logo)||text(story.description)||(Array.isArray(story.images)&&story.images.some(media))||(Array.isArray(story.faqs)&&story.faqs.some(x=>text(x?.title)&&text(x?.body)))||(typeof story.brand_store?.id==='string'&&/^[a-z0-9-]{8,}$/i.test(story.brand_store.id)));
 const stated=typeof plus?.has_brand_story==='boolean'?plus.has_brand_story:null;
 if(stated===false&&positive)return null;
 return stated===true||positive?true:stated;
};
const rainforestGallery = item => { const links=[item.main_image?.link,...(Array.isArray(item.images)?item.images.map(x=>x?.link):[])];const seen=new Set(),out=[];for(const link of links){try{const u=new URL(link);if(u.protocol!=='https:'||!['m.media-amazon.com','images-na.ssl-images-amazon.com'].includes(u.hostname)||u.username||u.password||u.port||u.search||u.hash)continue;const name=u.pathname.match(/\/images\/I\/([^/]+)$/)?.[1];if(!name)continue;const id=decodeURIComponent(name).split('._')[0].replace(/\.(?:jpe?g|png|webp)$/i,'');if(!id||seen.has(id))continue;seen.add(id);out.push(u.href);if(out.length===7)break}catch{}}return out;}; export function rainforest(key, fetcher=fetch, timeoutMs=15000) {
  return async ({asin, requireAsinMatch=false}) => {
    const url=new URL('https://api.rainforestapi.com/request');
    for (const [k,v] of Object.entries({type:'product',amazon_domain:'amazon.com',asin,customer_zipcode:'10001',include_a_plus_body:'true',api_key:key})) url.searchParams.set(k,v);
    const res=await getResponse(fetcher,url,timeoutMs); if(!res.ok) throw new Unavailable(); const data=await parseResponse(res),item=data?.product;
    if(!data?.request_info?.success) throw new Unavailable(); validate(item,asin);
    // A supplemental lookup must prove that its returned record is for the
    // requested ASIN before mixing its fields with the primary source.
    if(requireAsinMatch && (typeof item.asin!=='string'||item.asin.toUpperCase()!==asin)) throw new Unavailable('Supplement lacks matching ASIN');
    const plus=item.a_plus_content||{};
    const safeLine = value => { if(typeof value!=='string')return ''; const text=/[<>]/.test(value)?extractAplusText(value):value; return (text||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,2000); };
    const aPlusText=safeLine(plus.body_text)||extractAplusText(plus.body)||'';
    // Image-only enhanced content has no extractable text. An explicit
    // absence flag conflicts with an enhanced media image in the body, so
    // suppress the missing-content claim rather than treating empty text as
    // proof. The image alone does not identify Basic versus Premium A+.
    const enhancedImage=typeof plus.body==='string' && [...plus.body.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)].some(match=>{
      try { const u=new URL(match[1]); return u.protocol==='https:' && u.hostname==='m.media-amazon.com' && !u.username && !u.password && !u.port && /^\/images\/S\/aplus-media/i.test(u.pathname); } catch { return false; }
    });
    // Rainforest also documents an all_images array for enhanced content.
    // An explicit false flag conflicts with an image returned there, even
    // when the HTML/body text was omitted. A shared image path alone is not
    // proof of the content's type (or even whether it is Brand Story), so a
    // conflict changes the outcome to unknown rather than present.
    const enhancedImages=Array.isArray(plus.all_images) && plus.all_images.some(value=>{
      const raw=typeof value==='string'?value:typeof value?.link==='string'?value.link:typeof value?.url==='string'?value.url:null;
      if(!raw)return false;
      try {const u=new URL(raw);return u.protocol==='https:'&&['m.media-amazon.com','images-na.ssl-images-amazon.com'].includes(u.hostname)&&!u.username&&!u.password&&!u.port&&/^\/images\/[IS]\//i.test(u.pathname);}catch{return false;}
    });
    const extraParts=[safeLine(item.description),...(Array.isArray(item.feature_bullets)?item.feature_bullets.slice(0,20).map(x=>safeLine(typeof x==='string'?x:x?.text)):[]),aPlusText].filter(Boolean);
    const supplementText=[...new Set(extraParts)].join('\n').slice(0,10000)||null;
    return normalized(asin,{supplementText,title:item.title,brand:item.brand,description:safeLine(item.description)||null,bullets:Array.isArray(item.feature_bullets)?item.feature_bullets.slice(0,20).map(x=>safeLine(typeof x==='string'?x:x?.text)).filter(Boolean):[],imageCount:rainforestImageCount(item),imageCountComplete:false,imageUrls:rainforestGallery(item),aPlus:plus.has_a_plus_content===false&&(aPlusText||enhancedImage||enhancedImages)?null:typeof plus.has_a_plus_content==='boolean'?plus.has_a_plus_content:null,aPlusType:aplusTier(plus),brandStory:rainforestBrandStory(plus),videoCount:null});
  };
}
// Bright Data returns asynchronous snapshot IDs for slow jobs. Explicitly
// stop on pending; the caller must persist and resume the job before enabling.
const brightItem = (data, asin) => {
  const item=Array.isArray(data)?data[0]:data; validate(item,asin);
  // Bright Data documents is_aplus_premium as a Premium A+ indicator.
  // Its plus_content field is described only as "additional content", so a
  // false Premium flag does not by itself prove Basic A+ exists. If the
  // fields conflict, do not draw a conclusion from either one.
  const premium=item.is_aplus_premium===true && item.plus_content!==false;
  return normalized(asin,{title:item.title,brand:item.brand,description:typeof item.description==='string'?item.description:null,bullets:Array.isArray(item.features)?item.features.filter(x=>typeof x==='string'):[],imageCount:Number.isInteger(item.images_count)&&item.images_count>=0?item.images_count:null,imageCountComplete:false,aPlus:premium?true:null,aPlusType:premium?'premium':'unknown',brandStory:null,videoCount:Number.isInteger(item.video_count)&&item.video_count>=0?item.video_count:null});};
export function brightData(key, fetcher=fetch, timeoutMs=65000) {
  return async ({asin}) => {
    let res;
    try { res=await fetcher('https://api.brightdata.com/datasets/v3/scrape?dataset_id=gd_l7q7dkf244hwjntr0&notify=false&include_errors=true&format=json',{method:'POST',headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},body:JSON.stringify({input:[{url:`https://www.amazon.com/dp/${asin}`,zipcode:'10001'}],limit_per_input:1}),signal:AbortSignal.timeout(timeoutMs)}); }
    catch { throw new Pending('Dispatch outcome unknown; do not retry automatically'); }
    if(res.status===202) {
      let data; try { data=await res.json(); } catch { throw new Pending('Accepted job has no readable snapshot ID'); }
      const id=typeof data?.snapshot_id==='string' && /^[A-Za-z0-9_-]{1,200}$/.test(data.snapshot_id) ? data.snapshot_id : null;
      throw new Pending('Snapshot must be persisted and resumed',id);
    }
    if(res.status>=500) throw new Pending('Provider error after dispatch; outcome is uncertain');
    if(!res.ok) throw new Unavailable();
    let payload; try { payload=await res.json(); } catch { throw new Pending('Provider response unreadable; dispatch outcome unknown'); }
    if (payload && !Array.isArray(payload) && typeof payload.snapshot_id==='string') {
      const id=/^[A-Za-z0-9_-]{1,200}$/.test(payload.snapshot_id)?payload.snapshot_id:null;
      throw new Pending('Snapshot must be persisted and resumed',id);
    }
    return brightItem(payload,asin);
  };
}

// Resume only a previously recorded job; this never starts a new collection.
export function brightDataResult(key, fetcher=fetch) {
  return async ({asin, snapshotId}) => {
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(snapshotId || '')) throw new Pending('Snapshot ID unavailable');
    const base='https://api.brightdata.com/datasets/v3/';
    const headers={authorization:`Bearer ${key}`};
    let progress;
    try { const res=await fetcher(base+'progress/'+encodeURIComponent(snapshotId),{headers,signal:AbortSignal.timeout(15000)}); if(!res.ok) throw Error(); progress=await res.json(); }
    catch { throw new Pending('Snapshot status unavailable',snapshotId); }
    if(progress.status==='failed') throw new FailedSnapshot('Snapshot failed');
    if(progress.status!=='ready') throw new Pending('Snapshot is still processing',snapshotId);
    try { const res=await fetcher(base+'snapshot/'+encodeURIComponent(snapshotId)+'?format=json',{headers,signal:AbortSignal.timeout(15000)}); if(!res.ok)throw Error(); return brightItem(await res.json(),asin); }
    catch (error) { if (error instanceof Unavailable) throw new FailedSnapshot('Snapshot does not contain the requested listing'); throw new Pending('Snapshot result unavailable',snapshotId); }
  };
}
