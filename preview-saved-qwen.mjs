import {inspectQwenGallery,QWEN_IMAGE} from './qwen-gallery-analysis.mjs';
import {Pending} from './fallback.mjs';
export const QWEN_ASIN='B00G49QZXM';
const revision=1;
async function reserve(db,period,cap){
  if(period!=='2026-11'||!Number.isSafeInteger(cap)||cap<=0)return false;
  const result=await db.prepare(`WITH counts(shared_used, preview_used) AS MATERIALIZED (
    SELECT COALESCE((SELECT used FROM provider_usage WHERE provider=? AND period=?),0),COALESCE((SELECT used FROM provider_usage WHERE provider=? AND period=?),0)
  ) INSERT INTO provider_usage(provider,period,used)
    SELECT candidates.provider,candidates.period,1 FROM (SELECT ? AS provider,? AS period UNION ALL SELECT ?,?) AS candidates
    CROSS JOIN counts WHERE counts.shared_used < ? AND counts.preview_used=0
    ON CONFLICT(provider,period) DO UPDATE SET used=provider_usage.used+1 RETURNING provider`)
    .bind('ai_cloudflare',period,'ai_cloudflare_gallery_qwen_preview',period,'ai_cloudflare',period,'ai_cloudflare_gallery_qwen_preview',period,cap).all();
  return result?.results?.length===2;
}

// Call only after hostname, disabled-preview, free-plan and Access gates.
export async function previewSavedQwen({asin,db,store,binding,cloudflareCap,now=Date.now()}){
  const period=new Date(now).toISOString().slice(0,7);
  if(asin!==QWEN_ASIN||period!=='2026-11')throw Error('Not available');
  const source=await store.cachedSource(asin,now);
  if(source?.asin!==asin||source.marketplace!=='US'||source.imageUrls?.[2]!==QWEN_IMAGE)throw Error('Saved image unavailable');
  const data=new TextEncoder().encode(JSON.stringify({image:QWEN_IMAGE,revision}));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
  const cache='qwen-gallery-preview:'+asin,job='qwen-gallery-preview:'+asin;
  const read=async()=>{const row=await db.prepare('SELECT payload FROM fixture_reports WHERE asin=? AND source_hash=? AND analysis_revision=?').bind(cache,hash,revision).first();try{const value=JSON.parse(row?.payload||'null');return value&&['completed','unavailable'].includes(value.status)?value:null}catch{return null}};
  let saved=await read();if(saved)return saved;
  const token=crypto.randomUUID(),lock=await db.prepare(`INSERT INTO listing_jobs(asin,state,snapshot_id,updated_at) VALUES (?,'dispatching',?,?)
    ON CONFLICT(asin) DO UPDATE SET state='dispatching',snapshot_id=excluded.snapshot_id,updated_at=excluded.updated_at
    WHERE listing_jobs.state='dispatching' AND listing_jobs.updated_at < ? RETURNING snapshot_id`).bind(job,token,now,now-180000).first();
  if(lock?.snapshot_id!==token)throw new Pending('Image inspection in progress');
  try{
    saved=await read();if(saved)return saved;let reserved=false;
    const result=await inspectQwenGallery({enabled:true,imageUrl:QWEN_IMAGE,binding,reserve:async()=>{reserved=await reserve(db,period,Number(cloudflareCap));return reserved}});
    // Cache failures after reservation, so retries cannot trigger a second run.
    if(result.status==='completed'||(reserved&&result.status==='unavailable'))await db.prepare('INSERT INTO fixture_reports(asin,source_hash,analysis_revision,payload,created_at) VALUES(?,?,?,?,?) ON CONFLICT(asin,source_hash,analysis_revision) DO UPDATE SET payload=excluded.payload,created_at=excluded.created_at').bind(cache,hash,revision,JSON.stringify(result),now).run();
    return result;
  }finally{await db.prepare("DELETE FROM listing_jobs WHERE asin=? AND state='dispatching' AND snapshot_id=?").bind(job,token).run()}
}
