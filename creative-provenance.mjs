// Old SerpApi snapshots inferred A+ presence from an enhanced-media URL.
// Brand Story uses the same asset path, so that observation is ambiguous.
// Keep a positive only when a separately identified source establishes it.
export function safeCreativeEvidence(data) {
  if (!data) return data;
  const source = data.listingSource;
  const supplement = data.creativeSupplement;
  // Older snapshots did not retain proof that a supplemental response was
  // checked against this ASIN. Keep the source facts, but do not use those
  // historical creative flags to claim a customer has or lacks a feature.
  const verifiedSupplement = typeof data.asin === 'string' &&
    supplement?.provider === 'rainforest' && supplement.status === 'completed' &&
    supplement.asinVerified === data.asin;
  const rainforest = source === 'rainforest';
  const brightPremium = source === 'brightdata' && data.aPlusType === 'premium';
  const validAPlus = rainforest || (verifiedSupplement && supplement.aPlus === data.aPlus) ||
    (brightPremium && data.aPlus === true);
  const validBrandStory = rainforest || (verifiedSupplement && supplement.brandStory === data.brandStory);
  const validType = rainforest || (verifiedSupplement && supplement.aPlus === true && supplement.aPlusType === data.aPlusType) || brightPremium;
  return {
    ...data,
    ...(typeof data.aPlus === 'boolean' && !validAPlus ? {aPlus:null,aPlusType:'unknown'} : {}),
    ...(data.aPlusType && data.aPlusType !== 'unknown' && (!validType || data.aPlus !== true) ? {aPlusType:'unknown'} : {}),
    ...(typeof data.brandStory === 'boolean' && !validBrandStory ? {brandStory:null} : {})
  };
}
