// A verified same-ASIN supplement can fill missing gallery observations.
// It cannot establish that the provider returned the entire gallery.
export function fillGallery(primary, supplemental) {
  const result={...primary};
  if (!Number.isInteger(primary.imageCount) && Number.isInteger(supplemental?.imageCount) && supplemental.imageCount>0 && supplemental.imageCount<=100) {
    result.imageCount=supplemental.imageCount;
    result.imageCountComplete=false;
  }
  if ((!Array.isArray(primary.imageUrls) || primary.imageUrls.length===0) && Array.isArray(supplemental?.imageUrls)) {
    const seen=new Set(), urls=[];
    for (const raw of supplemental.imageUrls) {
      if(typeof raw!=='string')continue;
      try {
        const u=new URL(raw);
        if(u.protocol!=='https:' || !['m.media-amazon.com','images-na.ssl-images-amazon.com'].includes(u.hostname) || u.username || u.password || u.port || u.search || u.hash || !/^\/images\/I\/[^/]+$/.test(u.pathname))continue;
        const id=decodeURIComponent(u.pathname.split('/').at(-1)).split('._')[0].replace(/\.(?:jpe?g|png|webp)$/i,'');
        if(!id||seen.has(id))continue;
        seen.add(id);urls.push(u.href);
        if(urls.length===7)break;
      } catch { /* Ignore malformed or untrusted URLs. */ }
    }
    if(urls.length)result.imageUrls=urls;
  }
  return result;
}
