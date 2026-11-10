// The score can reflect only creative gaps which the captured data actually
// establishes. An unknown or incomplete field contributes no penalty.
export function creativeScoreDeduction(input = {}) {
  let deduction = 0;
  if (input.imageCountComplete === true && Number.isInteger(input.imageCount) && input.imageCount >= 0 && input.imageCount < 7) {
    deduction += 7 - input.imageCount;
  }
  const modules = Array.isArray(input.aPlusModules) ? input.aPlusModules.filter(m => m && m.scope === 'product_description') : [];
  const premiumKinds = new Set(['premium_carousel','premium_hotspot','premium_video','premium_qa','premium_comparison']);
  const basicKinds = new Set(['basic_image_text','basic_text','basic_image','basic_comparison']);
  const premium = modules.some(m => premiumKinds.has(m.kind));
  const basic = modules.length > 0 && input.aPlusModulesComplete === true && modules.every(m => basicKinds.has(m.kind));
  const moduleType = premium ? 'premium' : basic ? 'basic' : null;
  const declaredType = ['premium','basic'].includes(input.aPlusType) ? input.aPlusType : null;
  const contradictory = (moduleType && declaredType && moduleType !== declaredType) ||
    (input.aPlus === false && (modules.some(m => premiumKinds.has(m.kind) || basicKinds.has(m.kind)) || declaredType));
  if (!contradictory) {
    if (input.aPlus === false) deduction += 4;
    else if (input.aPlus === true && (moduleType || declaredType) === 'basic') deduction += 2;
  }
  if (input.brandStory === false) deduction += 3;
  if (input.videoCountScope === 'product_gallery' && input.videoCount === 0) deduction += 2;
  return deduction;
}
