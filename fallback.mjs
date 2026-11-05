// Shared ordered failover for injected source and AI adapters. A pending job
// must never be retried or bypassed: it may already have consumed a credit.
export class Pending extends Error {
  constructor(message, snapshotId = null) { super(message); this.snapshotId = snapshotId; }
}
export class Unavailable extends Error {}
export async function firstAvailable(order, adapters, input, reserve) {
  for (const name of order) {
    const adapter=adapters[name];
    if (!adapter) continue;
    try {
      if (!await reserve(name)) continue;
      const value=await adapter(input);
      if (value != null) return {provider:name,value};
    } catch (error) {
      if (error instanceof Pending) throw error;
      if (!(error instanceof Unavailable)) throw error;
    }
  }
  throw new Unavailable('No configured source is available.');
}
export const LISTING_ORDER=Object.freeze(['serpapi','brightdata','rainforest']);
export const AI_ORDER=Object.freeze(['gemini','openrouter','cloudflare']);
