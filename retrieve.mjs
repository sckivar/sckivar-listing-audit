import {firstAvailable, LISTING_ORDER, Pending, Unavailable, FailedSnapshot} from './fallback.mjs';
import {claimListingForIp} from './visitor-limit.mjs';
import {hasCompletedAnalysis} from './report-compat.mjs';
import {fillGallery} from './gallery-evidence.mjs';

// A title by itself cannot support a personalized text assessment. Require at
// least one substantive bullet or description from the same listing. This is
// a data-availability check, not a claim that omitted content is missing from
// the real Amazon page.
const hasAssessableText = data => {
  if (typeof data?.title !== 'string' || !data.title.trim()) return false;
  const meaningful = text => typeof text === 'string' && text.trim().length >= 12 &&
    (text.match(/[\p{L}\p{N}]/gu)?.length || 0) >= 10;
  const title=data.title.trim().toLowerCase();
  const tokens=text=>new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(t=>t.length>=3));
  const titleTerms=tokens(title);
  const distinct=text=>{if(!meaningful(text))return false;const normalized=text.trim().toLowerCase();if(normalized===title)return false;const words=tokens(normalized);let matching=0;for(const term of titleTerms)if(words.has(term))matching++;if(!(titleTerms.size>=5&&matching/titleTerms.size>=0.8&&normalized.length<=title.length*3))return true;return normalized.split(/[.!?;,]\s+/u).some(clause=>{const part=tokens(clause),novel=[...part].filter(t=>!titleTerms.has(t));const independent=/[.!?;]\s+/.test(normalized)||/^(?:includes?|features?|made (?:of|from|with)|designed (?:for|to)|measures?|contains?)\b/.test(clause.trim());return independent && clause.length>=35 && part.size>=6 && novel.length>=5 && novel.length/part.size>=0.6;});};
  return (Array.isArray(data.bullets) && data.bullets.some(distinct)) || distinct(data.description) || distinct(data.supplementText);
};

// Call only while the primary ASIN job lock is held. The primary lookup is
// already reserved and will be cached whether the supplement succeeds or
// fails, so a reload cannot dispatch a second Rainforest request. The source
// reservation remains consumed even on timeout or unreadable output.
const mayTryCreative=(data,now)=>!data.creativeSupplement || (data.creativeSupplement.status==='not_reserved' && Number.isSafeInteger(data.creativeSupplement.retryAfter) && data.creativeSupplement.retryAfter<=now);
const supplementCreative = async (data, asin, adapters, reserveSource, now, needText=false, supplementCap=null) => {
  // A missing Brand Story flag alone must not trigger another lookup; when
  // A+ is unknown, a single supplement may also provide Brand Story for free.
  if ((!needText && data.aPlus != null) || !mayTryCreative(data,now) || typeof adapters.rainforest !== 'function') return data;
  let reserved = false;
  try {
    reserved = await reserveSource('rainforest',supplementCap);
    if (!reserved) return {...data, creativeSupplement:{provider:'rainforest',status:'not_reserved',retryAfter:now+24*60*60*1000}};
    const extra = await adapters.rainforest({asin,requireAsinMatch:true});
    if (!extra || extra.asin !== asin) throw new Unavailable('Supplement ASIN mismatch');
    // Only explicitly mapped boolean source observations are used. A
    // contradiction is unknown, never silently declared present or missing.
    const combine=(a,b)=>typeof b!=='boolean'?a:typeof a!=='boolean'?b:a===b?a:null;
    const aPlus=combine(data.aPlus,extra.aPlus);
    const extraType=['basic','premium'].includes(extra.aPlusType)?extra.aPlusType:'unknown';
    const primaryType=['basic','premium'].includes(data.aPlusType)?data.aPlusType:'unknown';
    const aPlusType=aPlus===true&&extra.aPlus===true&&extraType!=='unknown'&&(primaryType==='unknown'||primaryType===extraType)?extraType:'unknown';
    return {...fillGallery(data,extra),
      aPlus,aPlusType,
      supplementText:typeof extra.supplementText==='string'?extra.supplementText:null,
      brandStory:combine(data.brandStory,extra.brandStory),
      creativeSupplement:{provider:'rainforest',status:'completed',capturedAt:now,asinVerified:asin,aPlus:extra.aPlus,aPlusType:extraType,brandStory:extra.brandStory}};
  } catch {
    return {...data,creativeSupplement:reserved?{provider:'rainforest',status:'unavailable'}:{provider:'rainforest',status:'not_reserved',retryAfter:now+24*60*60*1000}};
  }
};

// Previously captured listings can gain creative fields without another
// listing lookup. Preserve expiry and any concurrent analysis update.
const supplementCached = async (data,asin,store,adapters,reserveSource,now) => {
  if(data.aPlus!=null || !mayTryCreative(data,now) || typeof adapters.rainforest!=='function' || typeof store.mergeCreative!=='function') return data;
  const lock='creative:'+asin;
  if(!await store.beginJob(lock,now)) return data;
  let safeToRelease=true;
  try {
    const latest=await store.cached(asin,now) || (typeof store.cachedSource==='function'?await store.cachedSource(asin,now):null);
    if(!latest || latest.listingCapturedAt!==data.listingCapturedAt || latest.aPlus!=null || !mayTryCreative(latest,now)) return data;
    const extra=await supplementCreative(latest,asin,adapters,reserveSource,now);
    if(!extra.creativeSupplement) return data;
    // Once dispatched, do not unlock unless the terminal marker was durably
    // recorded. A database failure could otherwise cause a second paid call.
    safeToRelease=extra.creativeSupplement.status==='not_reserved';
    const merged=await store.mergeCreative(asin,data.listingCapturedAt,extra,now);
    if(!merged) return data;
    safeToRelease=true;
    return {...data,imageCount:merged.imageCount,imageCountComplete:merged.imageCountComplete,imageUrls:merged.imageUrls,aPlus:merged.aPlus,aPlusType:merged.aPlusType,brandStory:merged.brandStory,supplementText:merged.supplementText,analysis:merged.analysis,creativeSupplement:merged.creativeSupplement};
  } catch { return data;
  } finally { if(safeToRelease) await store.finishJob(lock); }
};

// All caps are supplied by configuration and default to zero. A request that
// might have reached a provider consumes a reservation even if it fails.
export async function retrieveListing({request, asin, store, adapters, caps, ipSecret, teamTest = false, enforceEmailLimit = false, enforceVisitorLimit = true, testSourceBudget = null, allowCreativeSupplement = false, allowNewCreativeSupplement = false, rainforestSupplementCap = null, now = Date.now()}) {
  if (!/^[A-Z0-9]{10}$/.test(asin)) throw new Error('Invalid ASIN');
  const period = new Date(now).toISOString().slice(0,7);
  const restrictedTest = !!testSourceBudget?.providerLimits;
  const testSourceAllowed = !restrictedTest ||
    (testSourceBudget.teamOnly === true && teamTest === true && asin === testSourceBudget.allowedAsin && period === testSourceBudget.month);
  let rainforestReserved=false, sourceReserved=false;
  const reserveSource = async (name, supplementCap=null) => {
    if(name==='rainforest' && rainforestReserved)return false;
    const providerPeriod = name === 'rainforest' ? 'lifetime' : period;
    const normalCap = Number(caps?.[name]) || 0;
    let providerCap = supplementCap===null ? normalCap : Math.min(normalCap,Number.isSafeInteger(supplementCap)&&supplementCap>0?supplementCap:0);
    if (testSourceBudget !== null) {
      if (!testSourceBudget || typeof store.reserveTestSource !== 'function') return false;
      let floors={};
      if (restrictedTest) {
        const limit=testSourceBudget.providerLimits[name];
        if (!testSourceAllowed || !limit || limit.period !== providerPeriod ||
            !Number.isSafeInteger(limit.cap) || !Number.isSafeInteger(limit.floor) ||
            !Number.isSafeInteger(testSourceBudget.floor)) return false;
        providerCap=Math.min(providerCap,limit.cap);
        floors={provider:limit.floor,test:testSourceBudget.floor};
      }
      const allowed=await store.reserveTestSource(name, providerPeriod, providerCap, testSourceBudget.key, testSourceBudget.cap, floors); if(allowed){sourceReserved=true;if(name==='rainforest')rainforestReserved=true;} return allowed;
    }
    const allowed=await store.reserve(name, providerPeriod, providerCap); if(allowed){sourceReserved=true;if(name==='rainforest')rainforestReserved=true;} return allowed;
  };
  const cached = await store.cached(asin, now);
  const usableCache = cached && (hasCompletedAnalysis(cached.analysis) || hasAssessableText(cached));
  const savedSource = !usableCache && typeof store.cachedSource === 'function' ? await store.cachedSource(asin, now) : null;
  // A saved capture is the source for repeat tests. Do not silently purchase a
  // second source lookup just because it lacks text or creative fields.
  if ((cached || savedSource) && !usableCache && !hasAssessableText(savedSource)) throw new Unavailable('Saved source has insufficient listing text');
  // Do not consume a visitor's single ASIN when the server cannot even start
  // a new lookup. Preserve the claim-before-dispatch ordering for all viable
  // work and for cached reports. A pending Bright Data job can be resumed
  // without new provider or audit quota, so it remains a viable path.
  if (!usableCache && !hasAssessableText(savedSource)) {
    if (!testSourceAllowed) throw new Unavailable('Listing source is restricted during the approved test');
    const hasConfiguredSource = Number.isSafeInteger(Number(caps?.audit)) && Number(caps.audit) > 0 &&
      LISTING_ORDER.some(name => typeof adapters[name] === 'function' && Number.isSafeInteger(Number(caps?.[name])) && Number(caps[name]) > 0);
    const pending = !hasConfiguredSource && typeof adapters.brightdataResume === 'function' && typeof store.job === 'function'
      ? await store.job(asin) : null;
    if (!hasConfiguredSource && !(pending?.state === 'pending' && pending.snapshot_id)) throw new Unavailable('No listing source available');
  }
  if (enforceVisitorLimit && !await claimListingForIp(request, asin, ipSecret, store, teamTest, {enforceEmail:enforceEmailLimit})) throw new Error('Listing allowance reached');
  // Preserve only a validated completed report even if its source is sparse;
  // a legacy score alone must not prevent a search for assessable text.
  // A completed report is already the result the visitor requested. Never
  // spend another provider credit or delay it solely to fill missing creative
  // fields; uncertain creative observations remain uncertain in the report.
  if (cached && hasCompletedAnalysis(cached.analysis)) return {source:'cache', data:cached};
  if (cached && hasAssessableText(cached)) return {source:'cache', data:allowCreativeSupplement ? await supplementCached(cached,asin,store,adapters,reserveSource,now) : cached};
  if (savedSource && hasAssessableText(savedSource)) return {source:'saved_listing', data:allowCreativeSupplement ? await supplementCached(savedSource,asin,store,adapters,reserveSource,now) : savedSource};
  if ((cached?.creativeSupplement?.status==='completed' || savedSource?.creativeSupplement?.status==='completed')) throw new Unavailable('Saved source has insufficient listing text');
  const validatedAdapters = {...adapters};
  for (const name of LISTING_ORDER) {
    if (typeof adapters[name] !== 'function') continue;
    validatedAdapters[name] = async input => {
      const data = await adapters[name](input);
      // A sparse primary response is not a completed listing. Try the next
      // provider in the configured order before spending Rainforest credits.
      if (!hasAssessableText(data)) throw new Unavailable('Provider returned insufficient listing text');
      return data;
    };
  }
  if (!await store.beginJob(asin, now)) {
    const job = await store.job(asin);
    // An unknown dispatch outcome has no snapshot to poll. Stop the client
    // promptly instead of reporting progress for two minutes; retain the lock
    // so a retry cannot consume another provider request.
    if (job?.state === 'uncertain') throw new Unavailable('Listing dispatch needs review');
    if (!restrictedTest && job?.state === 'pending' && job.snapshot_id && adapters.brightdataResume) {
      // Only retrieve an existing snapshot; this path never reserves or starts
      // another collection. Any error leaves the existing job in place.
      try {
        const data = {...await adapters.brightdataResume({asin, snapshotId:job.snapshot_id}), listingCapturedAt:now, listingSource:'brightdata'};
        if (!hasAssessableText(data)) throw new FailedSnapshot('Snapshot returned insufficient listing text');
        await store.saveCache(asin, data, now + 24 * 60 * 60 * 1000);
        await store.finishJob(asin);
        return {source:'brightdata', data};
      } catch (error) {
        if (!(error instanceof FailedSnapshot)) throw error;
        if (!await store.claimFailedSnapshot(asin, job.snapshot_id, now)) throw new Pending('Recovery already in progress');
        let recovered = false;
        let attempted = false;
        try {
          const result = await firstAvailable(['rainforest'], validatedAdapters, {asin}, async name => { const reserved = await reserveSource(name); attempted = reserved; return reserved; });
          recovered = true;
          result.value.listingCapturedAt = now;
          result.value.listingSource = result.provider;
          await store.saveCache(asin, result.value, now + 24 * 60 * 60 * 1000);
          await store.finishJob(asin);
          return {source:result.provider, data:result.value};
        } catch (recoveryError) {
          // Retain the failed snapshot so a later free allowance can retry
          // recovery without redispatching Bright Data or consuming audit quota.
          await store.setJob(asin, (recovered || attempted) ? 'uncertain' : 'pending', job.snapshot_id, now);
          throw recoveryError;
        }
      }
    }
    throw new Pending('A listing request is already in progress or needs review');
  }
  let providerCompleted = false;
  try {
    if (!await store.reserveAudit(asin, period, Math.min(Number(caps?.audit)||0, 100))) throw new Unavailable('Monthly audit allowance reached');
    const result = await firstAvailable(LISTING_ORDER, validatedAdapters, {asin}, reserveSource);
    providerCompleted = true;
    result.value.listingCapturedAt = now;
    result.value.listingSource = result.provider;
    if ((allowCreativeSupplement || allowNewCreativeSupplement) && result.provider === 'serpapi') result.value = await supplementCreative(result.value,asin,adapters,reserveSource,now,false,allowNewCreativeSupplement?rainforestSupplementCap:null);
    await store.saveCache(asin, result.value, now + 24 * 60 * 60 * 1000);
    await store.finishJob(asin);
    return {source:result.provider, data:result.value};
  } catch (error) {
    if (error instanceof Pending) {
      await store.setJob(asin, error.snapshotId ? 'pending' : 'uncertain', error.snapshotId, now);
    } else if (!providerCompleted) {
      // Only known, unsuccessful requests may be attempted again. Unknown
      // dispatch outcomes are represented by Pending and remain locked.
      if (error instanceof Unavailable) { if(sourceReserved) await store.setJob(asin,'uncertain',null,now); else await store.finishJob(asin); }
    }
    throw error;
  }
}
