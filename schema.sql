-- Database objects for the isolated audit application. Do not deploy without
-- configuring free-tier limits and confirming provider billing controls.
CREATE TABLE IF NOT EXISTS provider_usage (
  provider TEXT NOT NULL,
  period TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0 CHECK (used >= 0),
  PRIMARY KEY (provider, period)
);

CREATE TABLE IF NOT EXISTS listing_cache (
  asin TEXT NOT NULL,
  marketplace TEXT NOT NULL CHECK (marketplace = 'US'),
  postal_code TEXT NOT NULL CHECK (postal_code = '10001'),
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (asin, marketplace, postal_code)
);

-- A dispatching job with an uncertain result must be investigated, not retried.
CREATE TABLE IF NOT EXISTS listing_jobs (
  asin TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('dispatching', 'pending', 'uncertain')),
  snapshot_id TEXT,
  updated_at INTEGER NOT NULL
);

-- Keys are HMACs, never raw IP addresses or browser identifiers. An address
-- remains associated with its first ASIN until an administrator resets it.
CREATE TABLE IF NOT EXISTS visitor_allowance (
  identity_key TEXT PRIMARY KEY,
  asin TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Reserve one audit per ASIN and month so retries do not count twice.
CREATE TABLE IF NOT EXISTS audit_reservations (
  period TEXT NOT NULL,
  asin TEXT NOT NULL,
  PRIMARY KEY (period, asin)
);
