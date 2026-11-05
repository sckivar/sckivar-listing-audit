CREATE TABLE IF NOT EXISTS audit_request_limits (
 identity TEXT NOT NULL,
 day TEXT NOT NULL,
 used INTEGER NOT NULL CHECK (used BETWEEN 1 AND 5),
 PRIMARY KEY(identity, day)
);
