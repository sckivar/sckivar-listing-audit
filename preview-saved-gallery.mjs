import {approvedImageUrl, inspectGeminiGallery, validateGalleryFindings} from './gemini-gallery-analysis.mjs';
import {Pending} from './fallback.mjs';

// The fixed hostname is an additional defense beyond PREVIEW_DISABLED and
// Cloudflare Access: changing a production environment variable alone can
// never expose this diagnostic on the production Worker or custom domain.
export const SAVED_GALLERY_HOST = 'codex-audit-cached-review-sckivar-listing-audit.sckivar.workers.dev';
const revision = 2;
const periodFor = now => new Date(now).toISOString().slice(0,7);
const outcomes=new Set(['loaded','fetch_failed','timeout','redirect','http_error','unsupported_content_type','invalid_length','declared_too_large','missing_body','stream_too_large','empty_body']);
const types=new Set(['image/jpeg','image/png','image/webp','image/avif','image/gif','text/html','application/json','application/octet-stream','other']);
const modelOutcomes=new Set(['http_error','timeout','network_error','invalid_json','invalid_response','completed']);
function safeModelDiagnostic(value) {
  if(!value||!modelOutcomes.has(value.outcome))return null;
  return {outcome:value.outcome,...(Number.isInteger(value.httpStatus)&&value.httpStatus>=0&&value.httpStatus<=599?{httpStatus:value.httpStatus}:{})};
}
function safeDiagnostics(value) {
  if(!Array.isArray(value))return [];
  return value.slice(0,3).filter(x=>Number.isInteger(x?.index)&&x.index>=1&&x.index<=7&&outcomes.has(x.outcome)).map(x=>({
    index:x.index,outcome:x.outcome,
    ...(Number.isInteger(x.httpStatus)&&x.httpStatus>=0&&x.httpStatus<=599?{httpStatus:x.httpStatus}:{}),
    ...(types.has(x.contentType)?{contentType:x.contentType}:{}),
    ...(Number.isSafeInteger(x.declaredBytes)&&x.declaredBytes>=0?{declaredBytes:x.declaredBytes}:{}),
    ...(Number.isSafeInteger(x.bytesRead)&&x.bytesRead>=0&&x.bytesRead<=700001?{bytesRead:x.bytesRead}:{})
  })).sort((a,b)=>a.index-b.index);
}

async function reservePreviewGemini(db, period, cap, previewCap = 1) {
  if (!Number.isSafeInteger(cap) || cap <= 0 || ![1,2].includes(previewCap)) return false;
  // The preview normally consumes at most one call per month; the second is
  // allowed only for the explicitly enabled retry of a prior failed result.
  // Both calls must fit the existing finite shared Gemini monthly allowance.
  // Reserve both atomically to avoid racing other requests or wasting a
  // preview reservation when the shared allowance is exhausted.
  const result=await db.prepare(`WITH counts(shared_used, preview_used) AS MATERIALIZED (
      SELECT COALESCE((SELECT used FROM provider_usage WHERE provider = ? AND period = ?),0),
             COALESCE((SELECT used FROM provider_usage WHERE provider = ? AND period = ?),0)
    )
    INSERT INTO provider_usage (provider,period,used)
    SELECT candidates.provider,candidates.period,1
    FROM (SELECT ? AS provider, ? AS period UNION ALL SELECT ?, ?) AS candidates
    CROSS JOIN counts
    WHERE counts.shared_used < ? AND counts.preview_used < ?
    ON CONFLICT(provider,period) DO UPDATE SET used=provider_usage.used+1
    RETURNING provider`)
    .bind('ai_gemini',period,'ai_gemini_gallery_preview',period,
      'ai_gemini',period,'ai_gemini_gallery_preview',period,cap,previewCap).all();
  return result?.results?.length===2;
}

// One narrowly scoped re-evaluation of the revised prompt, not a general
// increase to preview usage. All three counters are reserved atomically.
async function reserveUpdatedPrompt(db, period, cap, cacheKey, previousHash) {
  if(period!=='2026-11'||cacheKey!=='gallery-preview:B00G49QZXM'||!Number.isSafeInteger(cap)||cap<=0)return false;
  const result=await db.prepare(`WITH counts(shared_used, preview_used, updated_used) AS MATERIALIZED (
      SELECT COALESCE((SELECT used FROM provider_usage WHERE provider=? AND period=?),0),
             COALESCE((SELECT used FROM provider_usage WHERE provider=? AND period=?),0),
             COALESCE((SELECT used FROM provider_usage WHERE provider=? AND period=?),0)
    ) INSERT INTO provider_usage (provider,period,used)
    SELECT candidates.provider,candidates.period,1
    FROM (SELECT ? AS provider,? AS period UNION ALL SELECT ?,? UNION ALL SELECT ?,?) AS candidates
    CROSS JOIN counts
    WHERE counts.shared_used < ? AND counts.preview_used = 2 AND counts.updated_used = 0
      AND EXISTS(SELECT 1 FROM fixture_reports WHERE asin=? AND source_hash=? AND analysis_revision=1
        AND json_valid(payload) AND json_extract(payload,'$.status')='completed' AND json_extract(payload,'$.retried')=1)
    ON CONFLICT(provider,period) DO UPDATE SET used=provider_usage.used+1
    RETURNING provider`)
    .bind('ai_gemini',period,'ai_gemini_gallery_preview',period,'ai_gemini_gallery_updated_prompt',period,
      'ai_gemini',period,'ai_gemini_gallery_preview',period,'ai_gemini_gallery_updated_prompt',period,
      cap,cacheKey,previousHash).all();
  return result?.results?.length===3;
}

/** Called only after the worker verifies hostname, preview flags and Access. */
export async function previewSavedGallery({asin,db,store,key,geminiCap,allowSecondCall=false,retryRequested=false,allowUpdatedPrompt=false,updatedPromptRequested=false,now=Date.now()}) {
  if (!/^[A-Z0-9]{10}$/.test(asin)) throw new Error('Invalid ASIN');
  const source=await store.cachedSource(asin,now);
  if (!source || source.asin!==asin || source.marketplace!=='US' || !Array.isArray(source.imageUrls)) throw new Error('Saved gallery unavailable');
  const imageUrls=source.imageUrls.slice(0,7).map(approvedImageUrl);
  const seen=new Set(), images=[];
  for (const [index,url] of imageUrls.entries()) {
    if (!url || seen.has(url)) continue;
    seen.add(url); images.push({index:index+1,url});
    if (images.length===3) break;
  }
  if (!images.length) throw new Error('Saved gallery unavailable');
  const bytes=new TextEncoder().encode(JSON.stringify({imageUrls,version:revision}));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const cacheKey='gallery-preview:'+asin;
  const updatedPrompt=allowUpdatedPrompt===true&&updatedPromptRequested===true&&asin==='B00G49QZXM'&&periodFor(now)==='2026-11';
  // Never fall through to the ordinary monthly diagnostic allowance when an
  // explicitly requested updated-prompt run is outside its narrow scope.
  if(updatedPromptRequested===true&&!updatedPrompt)return {status:'allowance_unavailable',findings:[]};
  const previousBytes=new TextEncoder().encode(JSON.stringify({imageUrls,version:1}));
  const previousHash=updatedPrompt?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',previousBytes)),b=>b.toString(16).padStart(2,'0')).join(''):null;
  const read=async()=>{
    const row=await db.prepare('SELECT payload FROM fixture_reports WHERE asin=? AND source_hash=? AND analysis_revision=?').bind(cacheKey,hash,revision).first();
    try {
      const value=JSON.parse(row?.payload||'null');
      if (!value || !['completed','unavailable'].includes(value.status)) return null;
      return {source:'saved_gallery',asin,images,status:value.status,findings:validateGalleryFindings(value,images.map(x=>x.index)),imageDiagnostics:safeDiagnostics(value.imageDiagnostics),modelDiagnostic:safeModelDiagnostic(value.modelDiagnostic),retried:value.retried===true};
    } catch { return null; }
  };
  const shouldRetry=value=>allowSecondCall===true&&retryRequested===true&&value?.status==='unavailable'&&!value.retried;
  let cached=await read(); if(cached&&!shouldRetry(cached))return cached;
  // A separate lease avoids contending with the existing text-only fixture
  // diagnostic. It can expire only after the bounded image/AI timeouts.
  const jobKey='gallery-preview:'+asin, token=crypto.randomUUID();
  const lease=await db.prepare(`INSERT INTO listing_jobs (asin,state,snapshot_id,updated_at)
    VALUES (?,'dispatching',?,?) ON CONFLICT(asin) DO UPDATE SET
    state='dispatching',snapshot_id=excluded.snapshot_id,updated_at=excluded.updated_at
    WHERE listing_jobs.state='dispatching' AND listing_jobs.updated_at < ? RETURNING snapshot_id`)
    .bind(jobKey,token,now,now-180000).first();
  if(lease?.snapshot_id!==token)throw new Pending('Gallery inspection is in progress');
  try {
    cached=await read();if(cached&&!shouldRetry(cached))return cached;
    const retrying=shouldRetry(cached);
    let reserved=false;const imageDiagnostics=[];let modelDiagnostic=null;
    const result=await inspectGeminiGallery({enabled:true,listing:{imageUrls},key,
      onImageDiagnostic:diagnostic=>imageDiagnostics.push(diagnostic),
      onModelDiagnostic:diagnostic=>{modelDiagnostic=safeModelDiagnostic(diagnostic)},
      reserve:async name=>{
        if(name!=='gemini')return false;
        reserved=updatedPrompt
          ?await reserveUpdatedPrompt(db,periodFor(now),Number(geminiCap),cacheKey,previousHash)
          :await reservePreviewGemini(db,periodFor(now),Number(geminiCap),retrying?2:1);
        return reserved;
      }});
    // A failed model call consumes the reservation and is cached so a browser
    // reload cannot spend another AI request. A missing configuration or image
    // fetch failure costs no AI call and is not cached.
    if(result.status==='completed'||(reserved&&result.status==='unavailable')) {
      await db.prepare('INSERT INTO fixture_reports (asin,source_hash,analysis_revision,payload,created_at) VALUES (?,?,?,?,?) ON CONFLICT(asin,source_hash,analysis_revision) DO UPDATE SET payload=excluded.payload,created_at=excluded.created_at')
        .bind(cacheKey,hash,revision,JSON.stringify({...result,imageDiagnostics:safeDiagnostics(imageDiagnostics),modelDiagnostic,retried:retrying}),now).run();
    }
    return {source:'saved_gallery',asin,images,...result,imageDiagnostics:safeDiagnostics(imageDiagnostics),modelDiagnostic,retried:retrying&&reserved};
  } finally {
    await db.prepare("DELETE FROM listing_jobs WHERE asin=? AND state='dispatching' AND snapshot_id=?").bind(jobKey,token).run();
  }
}
