import {ANALYSIS_REVISION, hasCompletedAnalysis} from './report-compat.mjs';
import {Pending} from './fallback.mjs';

// This path accepts only a previously captured fixture. It has no listing
// provider adapters; repeated tests cannot dispatch a product search.
export async function analyzeFixture({fixture,db,store,analyze,now=Date.now()}) {
  if (!fixture || !/^[A-Z0-9]{10}$/.test(fixture.asin||'') || !fixture.title || !Array.isArray(fixture.bullets)) throw Error('Invalid fixture');
  const data={asin:fixture.asin,title:fixture.title,bullets:fixture.bullets,imageCount:fixture.image_count??null,aPlus:fixture.a_plus_present??null,brandStory:fixture.brand_story_present??null,videoCount:null,marketplace:'US',postalCode:null,textComplete:false,historicalSnapshot:true,provenance:{source:fixture.source,capturedOn:fixture.captured_on,sourcePostalCode:null}};
  const bytes=new TextEncoder().encode(JSON.stringify({data,fixtureAssessmentRevision:3}));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const read=async()=>{
    const row=await db.prepare('SELECT payload FROM fixture_reports WHERE asin=? AND source_hash=? AND analysis_revision=?').bind(fixture.asin,hash,ANALYSIS_REVISION).first();
    try { const payload=JSON.parse(row?.payload||'null'); return hasCompletedAnalysis(payload?.analysis)?presentFixture(payload):null; } catch {return null;}
  };
  let result=await read(); if(result) return result;
  const job='fixture-analysis:'+fixture.asin;
  const lease=await store.beginAnalysisJob(job,now);
  if(!lease) throw new Pending('Analysis is already in progress');
  try {
    result=await read(); if(result) return result;
    const analysis=await analyze(data);
    if(!hasCompletedAnalysis(analysis)) throw Error('Analysis could not be scored');
    result={...data,analysis};
    await db.prepare('INSERT INTO fixture_reports (asin,source_hash,analysis_revision,payload,created_at) VALUES (?,?,?,?,?) ON CONFLICT(asin,source_hash,analysis_revision) DO NOTHING').bind(fixture.asin,hash,ANALYSIS_REVISION,JSON.stringify(result),now).run();
    return await read() || result;
  } finally {await store.finishAnalysisJob(job,lease);}
}

// Remove older, generic generated suffixes from semantic findings at read time.
const oldExplanations=[
  'A more specific timeframe can help shoppers decide whether it fits their planned activity.',
  'Clear quantity information helps shoppers compare options and decide how much they need.',
  'Clear guidance can help shoppers plan how to use the product during a longer activity.',
  'Clear guidance can help shoppers decide whether the product fits where they plan to use it.',
  'Clearer guidance can help shoppers with sensitive skin decide whether the product suits their needs.',
  'A clearer explanation can help shoppers understand how that claim relates to their intended use.'
];
export function presentFixture(payload) {
  const analysis=payload?.analysis;
  if (!Array.isArray(analysis?.semantic)) return payload;
  return {...payload,analysis:{...analysis,semantic:analysis.semantic.map(item=>{
    if(typeof item?.issue!=='string') return item;
    const suffix=oldExplanations.find(text=>item.issue.endsWith(' '+text));
    return suffix ? {...item,issue:item.issue.slice(0,-suffix.length-1).trimEnd()} : item;
  })}};
}
