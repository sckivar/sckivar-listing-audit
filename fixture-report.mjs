import {ANALYSIS_REVISION, hasUsableReport, markProvisional} from './report-compat.mjs';
import {Pending} from './fallback.mjs';
import {safeCreativeEvidence} from './creative-provenance.mjs';

// This path accepts only a previously captured fixture. It has no listing
// provider adapters; repeated tests cannot dispatch a product search.
export async function analyzeFixture({fixture,db,store,analyze,now=Date.now()}) {
  if (!fixture || !/^[A-Z0-9]{10}$/.test(fixture.asin||'') || !fixture.title || !Array.isArray(fixture.bullets)) throw Error('Invalid fixture');
  const data=safeCreativeEvidence({asin:fixture.asin,title:fixture.title,bullets:fixture.bullets,imageCount:fixture.image_count??null,aPlus:fixture.a_plus_present??null,brandStory:fixture.brand_story_present??null,videoCount:null,marketplace:'US',postalCode:null,textComplete:false,historicalSnapshot:true,provenance:{source:fixture.source,capturedOn:fixture.captured_on,sourcePostalCode:null}});
  const bytes=new TextEncoder().encode(JSON.stringify({data,fixtureAssessmentRevision:3}));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const read=async()=>{
    const row=await db.prepare('SELECT payload FROM fixture_reports WHERE asin=? AND source_hash=? AND analysis_revision=?').bind(fixture.asin,hash,ANALYSIS_REVISION).first();
    try { const payload=JSON.parse(row?.payload||'null'); return hasUsableReport(payload)?markProvisional(presentFixture(payload)):null; } catch {return null;}
  };
  let result=await read(); if(result) return result;
  const job='fixture-analysis:'+fixture.asin;
  const lease=await store.beginAnalysisJob(job,now);
  if(!lease) throw new Pending('Analysis is already in progress');
  try {
    result=await read(); if(result) return result;
    const analysis=await analyze(data);
    result={...data,analysis};
    if(!hasUsableReport(result)) throw Error('Analysis could not be scored');
    await db.prepare('INSERT INTO fixture_reports (asin,source_hash,analysis_revision,payload,created_at) VALUES (?,?,?,?,?) ON CONFLICT(asin,source_hash,analysis_revision) DO NOTHING').bind(fixture.asin,hash,ANALYSIS_REVISION,JSON.stringify(result),now).run();
    return await read() || markProvisional(result);
  } finally {await store.finishAnalysisJob(job,lease);}
}

// Preserve the explanatory context produced by the current assessment rules.
// Stripping these sentences here made saved reports less informative than the
// same analysis when returned immediately after generation.
export function presentFixture(payload) {
  return payload;
}
