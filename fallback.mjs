// Ordered failover; a pending collection must never be retried blindly.
export class Pending extends Error {
  constructor(message, snapshotId = null) { super(message); this.snapshotId = snapshotId; }
}export class Unavailable extends Error {}
export class FailedSnapshot extends Unavailable {}
export async function firstAvailable(order, adapters, input, reserve) {  let bestPartial = null;
  for (const name of order) {
    const adapter=adapters[name];
    if (!adapter) continue;
    try {
      if (!await reserve(name)) continue;
      const value=await adapter(input);      if (value != null) {
        if (order !== AI_ORDER || Number.isInteger(value.score)) return {provider:name,value};
        const quality = (value.semantic?.length || 0) + (value.questions?.length || 0);
        if (!bestPartial || quality > bestPartial.quality) bestPartial = {provider:name,value,quality};
      }
    } catch (error) {
      if (error instanceof Pending) throw error;
      if (order === AI_ORDER) console.warn('audit-ai-failure', name, /^(HTTP_[0-9]{3}|TIMEOUT|NETWORK_OR_RESPONSE)$/.test(error.message) ? error.message : 'INVALID_OR_UNAVAILABLE');
      if (!(error instanceof Unavailable)) throw error;
    }
  }  if (bestPartial) return {provider:bestPartial.provider,value:bestPartial.value};
  throw new Unavailable('No configured source is available.');
}
export const LISTING_ORDER=Object.freeze(['serpapi','brightdata','rainforest']);
export const AI_ORDER=Object.freeze(['gemini','openrouter','cloudflare']);
