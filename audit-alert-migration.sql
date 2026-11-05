ALTER TABLE detailed_audit_requests ADD COLUMN alert_state TEXT NOT NULL DEFAULT 'pending' CHECK (alert_state IN ('pending','dispatching','sent','uncertain'));
UPDATE detailed_audit_requests SET alert_state='uncertain' WHERE state='sent';
