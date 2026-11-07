-- Cached analyses of pinned, historical listing fixtures. These are kept
-- separate from ZIP-specific live listing caches and provider reservations.
CREATE TABLE IF NOT EXISTS fixture_reports (
  asin TEXT NOT NULL,
  source_hash TEXT NOT NULL,
  analysis_revision INTEGER NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (asin, source_hash, analysis_revision)
);
