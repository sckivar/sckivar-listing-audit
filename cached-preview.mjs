import {ANALYSIS_REVISION,hasUsableReport,markProvisional} from './report-compat.mjs';
import {safeCreativeEvidence} from './creative-provenance.mjs';
import {Pending} from './fallback.mjs';

// Private diagnostics may reassess already-captured product data. This has no
// listing-provider adapter and writes only to the isolated fixture_reports
// table, leaving the production listing cache and customer reports untouched.
export async function analyzeCachedPreview({asin,db,store,analyze,now=Date.now()}) {
  if (!/^[A-Z0-9]{10}$/.test(asin)) throw Error('Invalid ASIN');
  let stored=await store.cachedSource(asin,now);
  if (!stored) {
    // Legacy rows can predate capture timestamps. Read them only for this
    // protected diagnostic; the public retrieval path still enforces expiry.
    // Do not use this fallback to bypass the age limit on a dated snapshot.
    const row=await db.prepare("SELECT payload FROM listing_cache WHERE asin=? AND marketplace='US' AND postal_code='10001'").bind(asin).first();
    try {
      const value=JSON.parse(row?.payload||'null');
      if (value && typeof value==='object' && !Array.isArray(value) && value.listingCapturedAt == null) {
        const {analysis,...source}=value;
        stored={...source,listingCapturedAt:null,textComplete:false};
      }
    } catch { /* Invalid cached data is unavailable. */ }
  }
  const source=safeCreativeEvidence(stored);
  if (!source || source.asin!==asin || source.marketplace!=='US' || typeof source.title!=='string' || !source.title.trim()) throw Error('Saved source unavailable');
  const fields=['asin','title','brand','bullets','description','supplementText','imageCount','imageCountComplete','imageUrls','aPlus','brandStory','videoCount','videoCountScope','aPlusType','aPlusModules','aPlusModulesComplete','creativeSupplement','listingCapturedAt','listingSource','marketplace','postalCode','textComplete'];
  const data=Object.fromEntries(fields.filter(key=>source[key]!==undefined).map(key=>[key,source[key]]));
  data.historicalSnapshot=true;
  data.provenance={source:source.listingSource||'saved listing',capturedOn:Number.isSafeInteger(source.listingCapturedAt)?new Date(source.listingCapturedAt).toISOString().slice(0,10):null,sourcePostalCode:source.postalCode??null};
  const bytes=new TextEncoder().encode(JSON.stringify({data,cacheAssessmentRevision:1}));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const key='cache:'+asin;
  const read=async()=>{const row=await db.prepare('SELECT payload FROM fixture_reports WHERE asin=? AND source_hash=? AND analysis_revision=?').bind(key,hash,ANALYSIS_REVISION).first();try{const payload=JSON.parse(row?.payload||'null');return hasUsableReport(payload)?markProvisional(payload):null}catch{return null}};
  let report=await read(); if(report)return report;
  const job='fixture-analysis:'+asin, lease=await store.beginAnalysisJob(job,now);
  if(!lease)throw new Pending('Analysis is already in progress');
  try {
    report=await read();if(report)return report;
    const analysis=await analyze(data);
    report={...data,analysis};
    if(!hasUsableReport(report))throw Error('Analysis could not be scored');
    await db.prepare('INSERT INTO fixture_reports (asin,source_hash,analysis_revision,payload,created_at) VALUES (?,?,?,?,?) ON CONFLICT(asin,source_hash,analysis_revision) DO NOTHING').bind(key,hash,ANALYSIS_REVISION,JSON.stringify(report),now).run();
    return await read()||markProvisional(report);
  } finally {await store.finishAnalysisJob(job,lease)}
}
