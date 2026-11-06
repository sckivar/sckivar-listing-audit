// Preserve the existing shared test ceiling unless release explicitly turns
// it off. The key must not change: doing so would reset the spending count.
// Monthly and per-provider limits are enforced independently in both modes.
export function sourceTestBudget(env = {}) {
  if (env.TEST_SOURCE_BUDGET_MODE === 'off') return null;
  return {key: 'nov-6-test-budget', cap: 9};
}
