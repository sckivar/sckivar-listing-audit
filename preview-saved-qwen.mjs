import {inspectQwenGallery,QWEN_IMAGE} from './qwen-gallery-analysis.mjs';
import {Pending} from './fallback.mjs';
export const QWEN_ASIN='B00G49QZXM';
const revision=1;
async function reserve(db,period,cap,retry=false){
  if(period!=='2026-11'||!Number.isSafeInteger(cap)||cap<=0)return false;
  const counter=retry?'ai_cloudflare_gallery_qwen_retry':'ai_cloudflare_gallery_qwen_preview';
  const result=await db.prepare(`WITH counts(shared_used, preview_used, retry_used) AS MATERIALIZED (
    SELECT COALESCE((SELECT used FROM provider_usage WHERE provider=? AND period=?),0),COALESCE((SELECT used FROM provider_usage WHERE provider=? AND period=?),0),COALESCE((SELECT used FROM provider_usage WHERE provider=? AND period=?),0)
  ) INSERT INTO provider_usage(provider,period,used)
    SELECT candidates.provider,candidates.period,1 FROM (SELECT ? AS provider,? AS period UNION ALL SELECT ?,?) AS candidates
    CROSS JOIN counts WHERE counts.shared_used < ? AND ((?=0 AND counts.preview_used=0) OR (?=1 AND counts.preview_used=1 AND counts.retry_used=0))
    ON CONFLICT(provider,period) DO UPDATE SET used=provider_usage.used+1 RETURNING provider`)
    .bind('ai_cloudflare',period,'ai_cloudflare_gallery_qwen_preview',period,'ai_cloudflare_gallery_qwen_retry',period,'ai_cloudflare',period,counter,period,cap,retry?1:0,retry?1:0).all();
  return result?.results?.length===2;
}

// Call only after hostname, disabled-preview, free-plan and Access gates.
export async function previewSavedQwen({asin,db,store,binding,cloudflareCap,retry=false,now=Date.now()}){
  const period=new Date(now).toISOString().slice(0,7);
  if(asin!==QWEN_ASIN||period!=='2026-11')throw Error('Not available');
  const source=await store.cachedSource(asin,now);
  if(source?.asin!==asin||source.marketplace!=='US'||source.imageUrls?.[2]!==QWEN_IMAGE)throw Error('Saved image unavailable');
  const data=new TextEncoder().encode(JSON.stringify({image:QWEN_IMAGE,revision}));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
  const cache='qwen-gallery-preview:'+asin,job='qwen-gallery-preview:'+asin;
  const read=async()=>{const row=await db.prepare('SELECT payload FROM fixture_reports WHERE asin=? AND source_hash=? AND analysis_revision=?').bind(cache,hash,revision).first();try{const value=JSON.parse(row?.payload||'null');return value&&['completed','unavailable'].includes(value.status)?value:null}catch{return null}};
  let saved=await read();if(saved)return saved;
  const previous=await db.prepare('SELECT state,snapshot_id,updated_at FROM listing_jobs WHERE asin=?').bind(job).first();
  if(retry){if(previous?.state!=='dispatching'||!Number.isSafeInteger(previous.updated_at)||previous.updated_at>=now-180000)throw new Pending('Prior inspection is still running');}
  else if(previous?.state==='dispatching')throw new Pending('Prior inspection needs review');
  const token=crypto.randomUUID(),lock=await db.prepare(`INSERT INTO listing_jobs(asin,state,snapshot_id,updated_at) VALUES (?,'dispatching',?,?)
    ON CONFLICT(asin) DO UPDATE SET state='dispatching',snapshot_id=excluded.snapshot_id,updated_at=excluded.updated_at
    WHERE listing_jobs.state='dispatching' AND listing_jobs.updated_at < ? RETURNING snapshot_id`).bind(job,token,now,now-180000).first();
  if(lock?.snapshot_id!==token)throw new Pending('Image inspection in progress');
  let reserved=false;
  try{
    saved=await read();if(saved)return saved;
    const result=await inspectQwenGallery({enabled:true,imageUrl:QWEN_IMAGE,binding,reserve:async()=>{reserved=await reserve(db,period,Number(cloudflareCap),retry);return reserved}});
    // Cache failures after reservation, so retries cannot trigger a second run.
    if(result.status==='completed'||(reserved&&result.status==='unavailable')) {
      // A stale earlier invocation must not overwrite the current lease's result.
      await db.prepare(`INSERT INTO fixture_reports(asin,source_hash,analysis_revision,payload,created_at)
        SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM listing_jobs WHERE asin=? AND state='dispatching' AND snapshot_id=?)
        ON CONFLICT(asin,source_hash,analysis_revision) DO UPDATE SET payload=excluded.payload,created_at=excluded.created_at`)
        .bind(cache,hash,revision,JSON.stringify(result),now,job,token).run();
    }
    return result;
  }finally{
    if(retry&&!reserved&&previous?.snapshot_id)await db.prepare("UPDATE listing_jobs SET snapshot_id=?,updated_at=? WHERE asin=? AND state='dispatching' AND snapshot_id=?").bind(previous.snapshot_id,previous.updated_at,job,token).run();
    else await db.prepare("DELETE FROM listing_jobs WHERE asin=? AND state='dispatching' AND snapshot_id=?").bind(job,token).run();
  }
}

export async function savedQwenStatus({asin,db,store,now=Date.now()}){
  if(asin!==QWEN_ASIN||new Date(now).toISOString().slice(0,7)!=='2026-11')throw Error('Not available');
  const source=await store.cachedSource(asin,now);if(source?.asin!==asin||source.marketplace!=='US'||source.imageUrls?.[2]!==QWEN_IMAGE)throw Error('Saved image unavailable');
  const data=new TextEncoder().encode(JSON.stringify({image:QWEN_IMAGE,revision}));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
  const key='qwen-gallery-preview:'+asin;
  const row=await db.prepare('SELECT payload FROM fixture_reports WHERE asin=? AND source_hash=? AND analysis_revision=?').bind(key,hash,revision).first();
  try{const value=JSON.parse(row?.payload||'null');if(value&&['completed','unavailable'].includes(value.status))return value}catch{}
  const job=await db.prepare('SELECT state,updated_at FROM listing_jobs WHERE asin=?').bind(key).first();
  if(job?.state==='dispatching'&&Number.isSafeInteger(job.updated_at))return{status:job.updated_at<now-180000?'stalled':'in_progress'};
  return{status:'no_result'};
}
