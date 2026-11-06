// Operator-controlled provider allowance policy. Only opt in after confirming
// the provider account will stop at its free allowance without paid top-ups or
// automatic renewals. Unset or malformed settings retain the configured cap.
// This affects provider call accounting only: per-audit and shared test budgets
// continue to apply independently.
const flags = Object.freeze({
  serpapi: 'SERPAPI_NATIVE_ALLOWANCE',
  brightdata: 'BRIGHTDATA_NATIVE_ALLOWANCE',
  rainforest: 'RAINFOREST_NATIVE_ALLOWANCE',
  gemini: 'GEMINI_NATIVE_ALLOWANCE',
  openrouter: 'OPENROUTER_NATIVE_ALLOWANCE',
  cloudflare: 'CF_AI_NATIVE_ALLOWANCE'
});
export function providerAllowance(env, provider, configuredCap) {
  const flag = flags[provider];
  if (flag && env?.[flag] === 'true') return Number.MAX_SAFE_INTEGER;
  const cap = Number(configuredCap);
  return Number.isSafeInteger(cap) && cap > 0 ? cap : 0;
}
