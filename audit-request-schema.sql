-- Optional migration; intentionally not applied by the private preview.
-- The submission contains personal data and needs a retention policy before use.
CREATE TABLE IF NOT EXISTS detailed_audit_requests (
  event_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  first_name TEXT NOT NULL,
  asin TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('queued','looking_up','manual_review','dispatching','sent')),
  contact_id TEXT,
  task_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
-- A repeated request for the same listing is the same team task, even after refresh.
CREATE UNIQUE INDEX IF NOT EXISTS detailed_audit_one_per_listing ON detailed_audit_requests(email, asin);
