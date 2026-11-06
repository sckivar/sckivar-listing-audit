// D1-backed accounting. Limits are explicitly configured and default to zero.
// A reservation is intentionally not refunded: a timed-out request may be billed.
export class AuditStore {
  constructor(db) { this.db = db; }

  // Pinned historical fixtures are separate from ZIP-specific live caches.
  // The caller must independently validate their fields and provenance.
  async fixture(asin) {
    const row = await this.db.prepare('SELECT payload FROM listing_fixture WHERE asin = ?').bind(asin).first();
    if (!row) return null;
    try { return JSON.parse(row.payload); } catch { return null; }
  }

  async reserve(provider, period, cap) {
    if (!Number.isSafeInteger(cap) || cap <= 0) return false;
    const row = await this.db.prepare(`INSERT INTO provider_usage (provider, period, used)
      VALUES (?, ?, 1)
      ON CONFLICT(provider, period) DO UPDATE SET used = used + 1
      WHERE used < ? RETURNING used`).bind(provider, period, cap).first();
    return !!row;
  }

  // Reserve once per listing and month while preserving legacy usage.
  async reserveAudit(asin, period, cap) {
    if (!/^[A-Z0-9]{10}$/.test(asin) || !/^\d{4}-\d{2}$/.test(period) || !Number.isSafeInteger(cap) || cap <= 0) return false;
    const row = await this.db.prepare(`INSERT INTO audit_reservations (period, asin)
      SELECT ?, ? WHERE EXISTS (SELECT 1 FROM audit_reservations WHERE period = ? AND asin = ?)
        OR ((SELECT COUNT(*) FROM audit_reservations WHERE period = ?) +
          COALESCE((SELECT used FROM provider_usage WHERE provider = 'audit' AND period = ?), 0)) < ?
      ON CONFLICT(period, asin) DO UPDATE SET asin = excluded.asin RETURNING asin`)
      .bind(period, asin, period, asin, period, period, cap).first();
    return !!row;
  }

  async cached(asin, now = Date.now()) {
    const row = await this.db.prepare(`SELECT payload FROM listing_cache
      WHERE asin = ? AND marketplace = 'US' AND postal_code = '10001' AND expires_at > ?`)
      .bind(asin, now).first();
    if (!row) return null;
    try { return JSON.parse(row.payload); } catch { return null; }
  }

  async cachedSource(asin, now = Date.now()) { const row = await this.db.prepare("SELECT payload FROM listing_cache WHERE asin = ? AND marketplace = 'US' AND postal_code = '10001'").bind(asin).first(); if (!row) return null; try { const value = JSON.parse(row.payload); const captured = value.listingCapturedAt; if (!Number.isSafeInteger(captured) || captured > now || now - captured >= 30 * 24 * 60 * 60 * 1000) return null; const {analysis, ...source} = value; return source; } catch { return null; } }

  async saveCache(asin, payload, expiresAt) {
    await this.db.prepare(`INSERT INTO listing_cache (asin, marketplace, postal_code, payload, expires_at)
      VALUES (?, 'US', '10001', ?, ?) ON CONFLICT(asin, marketplace, postal_code)
      DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at`)
      .bind(asin, JSON.stringify(payload), expiresAt).run();
  }

  async beginJob(asin, now = Date.now()) {
    const row = await this.db.prepare(`INSERT INTO listing_jobs (asin, state, updated_at)
      VALUES (?, 'dispatching', ?) ON CONFLICT(asin) DO NOTHING RETURNING asin`)
      .bind(asin, now).first();
    return !!row;
  }

  async setJob(asin, state, snapshotId, now = Date.now()) {
    if (!['pending', 'uncertain'].includes(state)) throw new Error('Invalid job state');
    if (state === 'pending' && !snapshotId) throw new Error('A pending job needs its snapshot ID');
    await this.db.prepare(`UPDATE listing_jobs SET state = ?, snapshot_id = ?, updated_at = ? WHERE asin = ?`)
      .bind(state, snapshotId || null, now, asin).run();
  }  async claimFailedSnapshot(asin, snapshotId, now = Date.now()) {
    const row = await this.db.prepare(`UPDATE listing_jobs SET state = 'dispatching', updated_at = ? WHERE asin = ? AND state = 'pending' AND snapshot_id = ? RETURNING asin`).bind(now, asin, snapshotId).first();
    return !!row;
  }

  async job(asin) {
    return this.db.prepare('SELECT state, snapshot_id, updated_at FROM listing_jobs WHERE asin = ?')
      .bind(asin).first();
  }

  async finishJob(asin) {
    await this.db.prepare('DELETE FROM listing_jobs WHERE asin = ?').bind(asin).run();
  }

  async claimVisitor(identityKey, asin, now = Date.now()) {
    // Idempotent for the same ASIN; a different ASIN never overwrites the claim.
    const row = await this.db.prepare(`INSERT INTO visitor_allowance (identity_key, asin, created_at)
      VALUES (?, ?, ?) ON CONFLICT(identity_key) DO UPDATE SET asin = excluded.asin
      WHERE visitor_allowance.asin = excluded.asin RETURNING asin`)
      .bind(identityKey, asin, now).first();
    return !!row;
  }
}
