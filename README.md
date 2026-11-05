# Sckivar listing audit: Cloudflare staging

This code is a staging implementation. Live lookup is disabled by default and
the outreach email helper must not link to it until the complete flow is tested.
The example listing is a partial, previously captured sample; it uses no
listing-provider requests and is not a live Sckivar assessment.

`pneuma-fixture.sql` creates and seeds a separate, pinned `listing_fixture`
table for the previously retrieved Pneuma US snapshot. Its original SerpApi
request had no ZIP parameter; the stored source ZIP is therefore unknown.
The worker serves this fixture without calling any provider, falling back to
the embedded copy if the table is unavailable or the row is invalid. Apply the
SQL migration to the private D1 database before relying on database storage.
This historical snapshot does not automatically refresh or establish current
listing accuracy. The preview report uses separate sample presentation text.

The Cloudflare D1 database `sckivar-listing-audit` has been created with the
tables in `schema.sql`. `wrangler.toml` binds this database and keeps every
provider cap at zero. Do not set `LIVE_AUDIT_ENABLED` to true until secrets,
confirmed free limits, billing protections, provider response mappings, AI
responses, and the public user journey have been verified. A workers.dev URL
is public to anyone who has it; noindex is not access control.

The intended provider order is SerpApi, Bright Data, Rainforest. Rainforest's
trial cap is lifetime, not monthly. The AI order is Gemini, OpenRouter's free
router, Cloudflare Workers AI. AI and source requests reserve allowance before
running. Cached results and recovered Bright Data snapshots do not create a new
collection. An uncertain Bright Data dispatch stays locked for manual review.

One IP is associated with its first ASIN until manually reset; shared or
changing IPs can lead to incorrect blocks or allow circumvention. Addresses are
stored as keyed hashes, not raw IPs. A monthly total of at most 100 uncached
audits is enforced by configuration, subject to confirmed provider allowances.

The local detailed-audit route creates a task on a matched Apollo contact and
then sets the dedicated alert field, which is intended to trigger the existing
Apollo email workflow. It is disabled in the deployed configuration. Contact
updates for members of the existing website-inquiries list are held for manual
review because another workflow could send a new-thread message. This is not
a complete solution for all contacts and must not be enabled for clients yet.
The code does not insert an internal notification into the original Gmail thread.

The local tests use fake providers and an in-memory SQLite database. They do
not test real account credentials, free-tier billing behavior, customer report
accuracy, Apollo workflow delivery, or the original-thread requirement.
