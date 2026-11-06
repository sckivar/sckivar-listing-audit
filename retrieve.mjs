import {firstAvailable, LISTING_ORDER, Pending, Unavailable, FailedSnapshot} from './fallback.mjs';
import {claimListingForIp} from './visitor-limit.mjs';

// Require useful listing text before spending AI calls on a new source result.
const hasAssessableText = data => {
  if (typeof data?.title !== 'string' || !data.title.trim()) return false;
  const meaningful = text => typeof text === 'string' && text.trim().length >= 12 && (text.match(/[\p{L}\p{N}]/gu)?.length || 0) >= 10;
  return (Array.isArray(data.bullets) && data.bullets.some(meaningful)) || meaningful(data.description);
};
const hasCompletedAnalysis = data => data?.analysis?.version === 3 && Number.isInteger(data.analysis.score) && data.analysis.score >= 0 && data.analysis.score <= 100 && Array.isArray(data.analysis.semantic) && Array.isArray(data.analysis.questions);

// All caps are supplied by configuration and default to zero. A request that
// might have reached a provider consumes a reservation even if it fails.
export async function retrieveListing({request, asin, store, adapters, caps, ipSecret, teamTest = false, testSourceBudget = null, now = Date.now()}) {
  if (!/^[A-Z0-9]{10}$/.test(asin)) throw new Error('Invalid ASIN');
  const period = new Date(now).toISOString().slice(0,7);
  const reserveSource = name => { const providerPeriod=name==='rainforest'?'lifetime':period; const cap=Number(caps?.[name])||0; if(testSourceBudget!==null) {if(!testSourceBudget || typeof store.reserveTestSource!=='function') return false; return store.reserveTestSource(name,providerPeriod,cap,testSourceBudget.key,testSourceBudget.cap);} return store.reserve(name,providerPeriod,cap); };
  if (!await claimListingForIp(request, asin, ipSecret, store, teamTest)) throw new Error('Listing allowance reached');
  const cached = await store.cached(asin, now);
  if (cached && (hasCompletedAnalysis(cached) || hasAssessableText(cached))) return {source:'cache', data:cached};
  const savedSource = await store.cachedSource(asin, now);
  if (savedSource && hasAssessableText(savedSource)) return {source:'saved_listing', data:savedSource};
  const validatedAdapters = {...adapters};
  for (const name of LISTING_ORDER) {
    if (typeof adapters[name] !== 'function') continue;
    validatedAdapters[name] = async input => {
      const data = await adapters[name](input);
      if (!hasAssessableText(data)) throw new Unavailable('Provider returned insufficient listing text');
      return data;
    };
  }
  if (!await store.beginJob(asin, now)) {
    const job = await store.job(asin);
    if (job?.state === 'pending' && job.snapshot_id && adapters.brightdataResume) {
      // Only retrieve an existing snapshot; this path never reserves or starts
      // another collection. Any error leaves the existing job in place.
      try {
        const data = {...await adapters.brightdataResume({asin, snapshotId:job.snapshot_id}), listingCapturedAt:now};
      if (!hasAssessableText(data)) throw new FailedSnapshot('Snapshot returned insufficient listing text');
      await store.saveCache(asin, data, now + 24 * 60 * 60 * 1000);
      await store.finishJob(asin);
      return {source:'brightdata', data};
      } catch (error) {
        if (!(error instanceof FailedSnapshot)) throw error;
        if (!await store.claimFailedSnapshot(asin, job.snapshot_id, now)) throw new Pending('Recovery already in progress');
        let recovered = false, attempted = false;
        try {
          const result = await firstAvailable(['rainforest'], validatedAdapters, {asin}, async name=>{const reserved=await reserveSource(name); attempted=reserved; return reserved;});
          recovered = true; result.value.listingCapturedAt = now;
          await store.saveCache(asin, result.value, now + 24 * 60 * 60 * 1000);
          await store.finishJob(asin);
          return {source:result.provider, data:result.value};
        } catch (recoveryError) {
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
    const result = await firstAvailable(LISTING_ORDER, validatedAdapters, {asin},
      reserveSource);
    providerCompleted = true; result.value.listingCapturedAt = now;
    await store.saveCache(asin, result.value, now + 24 * 60 * 60 * 1000);
    await store.finishJob(asin);
    return {source:result.provider, data:result.value};
  } catch (error) {
    if (error instanceof Pending) {
      await store.setJob(asin, error.snapshotId ? 'pending' : 'uncertain', error.snapshotId, now);
    } else if (!providerCompleted) {
      // Only known, unsuccessful requests may be attempted again. Unknown
      // dispatch outcomes are represented by Pending and remain locked.
      if (error instanceof Unavailable) await store.finishJob(asin);
    }
    throw error;
  }
}
