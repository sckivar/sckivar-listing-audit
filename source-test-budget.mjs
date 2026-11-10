// Preserve the existing shared test ceiling unless release explicitly turns
// it off. The key must not change: doing so would reset the spending count.
// Monthly and per-provider limits are enforced independently in both modes.
export function sourceTestBudget(env = {}) {
  if (env.TEST_SOURCE_BUDGET_MODE === 'off') return null;
  // A separately approved, one-listing test. These absolute counter ranges
  // deliberately depend on the existing ledger rather than resetting it.
  // This mode expires with the November SerpApi accounting period and must
  // never be used as the public-release configuration.
  if (env.TEST_SOURCE_BUDGET_MODE === 'approved-final') return {
    key: 'nov-6-test-budget', cap: 10, floor: 8,
    teamOnly: true, allowedAsin: 'B00G49QZXM', month: '2026-11',
    providerLimits: {
      serpapi: {period: '2026-11', floor: 9, cap: 10},
      rainforest: {period: 'lifetime', floor: 4, cap: 5}
    }
  };
  // Existing deployments without an explicit mode retain the previous cap.
  // A misspelled or unknown explicit mode must not grant even that allowance.
  if (env.TEST_SOURCE_BUDGET_MODE == null || env.TEST_SOURCE_BUDGET_MODE === '' || env.TEST_SOURCE_BUDGET_MODE === 'bounded') return {key: 'nov-6-test-budget', cap: 9};
  return {key: 'nov-6-test-budget', cap: 0};
}
