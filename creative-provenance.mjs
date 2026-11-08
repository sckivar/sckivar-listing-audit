// Old SerpApi snapshots inferred A+ presence from an enhanced-media URL.
// Brand Story uses the same asset path, so that observation is ambiguous.
// Keep a positive only when a separately identified source establishes it.
export function safeCreativeEvidence(data) {
  if (!data || data.aPlus !== true) return data;
  const source = data.listingSource;
  const rainforest = source === 'rainforest' ||
    (data.creativeSupplement?.provider === 'rainforest' &&
     data.creativeSupplement?.status === 'completed' &&
     data.creativeSupplement?.aPlus === true);
  const brightPremium = source === 'brightdata' && data.aPlusType === 'premium';
  if (rainforest || brightPremium) return data;
  return {...data, aPlus:null, aPlusType:'unknown'};
}
