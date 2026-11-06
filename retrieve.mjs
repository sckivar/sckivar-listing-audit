import {firstAvailable, LISTING_ORDER, Pending, Unavailable, FailedSnapshot} from './fallback.mjs';
import {claimListingForIp} from './visitor-limit.mjs';

// All caps are supplied by configuration and default to zero. A request that
// might have reached a provider consumes a reservation even if it fails.
export async function retrieveListing({request, asin, store, adapters, caps, ipSecret, now = Date.now()}) {
  if (!/^[A-Z0-9]{10}$/.test(asin)) throw new Error('Invalid ASIN');
  if (!await claimListingForIp(request, asin, ipSecret, store)) throw new Error('Listing allowance reached');
  const cached = await store.cached(asin, now);
  if (cached) return {source:'cache', data:cached}; const savedSource = await store.cachedSource(asin, now); if (savedSource) return {source:'saved_listing', data:savedSource};
  if (!await store.beginJob(asin, now)) {
    const job = await store.job(asin);
    if (job?.state === 'pending' && job.snapshot_id && adapters.brightdataResume) {
      // Only retrieve an existing snapshot; this path never reserves or starts
      // another collection. Any error leaves the existing job in place.
      try {
        const data = {...await adapters.brightdataResume({asin, snapshotId:job.snapshot_id}), listingCapturedAt:now};
      await store.saveCache(asin, data, now + 24 * 60 * 60 * 1000);
      await store.finishJob(asin);
      return {source:'brightdata', data};
      } catch (error) {
        if (!(error instanceof FailedSnapshot)) throw error;
        if (!await store.claimFailedSnapshot(asin, job.snapshot_id, now)) throw new Pending('Recovery already in progress');
        let recovered = false;
        try {
          const result = await firstAvailable(['rainforest'], adapters, {asin}, name => store.reserve(name, 'lifetime', Number(caps?.[name]) || 0));
          recovered = true; result.value.listingCapturedAt = now;
          await store.saveCache(asin, result.value, now + 24 * 60 * 60 * 1000);
          await store.finishJob(asin);
          return {source:result.provider, data:result.value};
        } catch (recoveryError) {
          await store.setJob(asin, recovered ? 'uncertain' : 'pending', job.snapshot_id, now);
          throw recoveryError;
        }
      }
    }
    throw new Pending('A listing request is already in progress or needs review');
  }
  const period = new Date(now).toISOString().slice(0,7);
  let providerCompleted = false;
  try {
    if (!await store.reserveAudit(asin, period, Math.min(Number(caps?.audit)||0, 100))) throw new Unavailable('Monthly audit allowance reached');
    const result = await firstAvailable(LISTING_ORDER, adapters, {asin},
      name => store.reserve(name, name === 'rainforest' ? 'lifetime' : period, Number(caps?.[name]) || 0));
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
