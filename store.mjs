import {fillGallery} from './gallery-evidence.mjs';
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

  // Charge the audit allowance once per ASIN and month, including failed
  // attempts. A retry of the same listing is free; a new listing is admitted
  // only while the month remains below its configured cap. Existing legacy
  // audit usage remains part of the cap after this migration.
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

  // Test-only: a single atomic SQLite statement reserves both counters.
  // A materialized snapshot evaluates both limits before either row changes.
  // No provider request is dispatched unless both reservations succeed.
  async reserveTestSource(provider, providerPeriod, providerCap, testKey, testCap, floors = {}) {
    if (!['serpapi', 'brightdata', 'rainforest'].includes(provider) ||
        !Number.isSafeInteger(providerCap) || providerCap <= 0 ||
        !Number.isSafeInteger(testCap) || testCap <= 0 ||
        !Number.isSafeInteger(floors.provider ?? 0) || (floors.provider ?? 0) < 0 ||
        !Number.isSafeInteger(floors.test ?? 0) || (floors.test ?? 0) < 0 ||
        typeof testKey !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(testKey) ||
        typeof providerPeriod !== 'string' || !providerPeriod) return false;
    const globalProvider = 'test_source_attempts';
    const result = await this.db.prepare(`WITH counts(provider_used, global_used) AS MATERIALIZED (
        SELECT COALESCE((SELECT used FROM provider_usage WHERE provider = ? AND period = ?), 0),
               COALESCE((SELECT used FROM provider_usage WHERE provider = ? AND period = ?), 0)
      )
      INSERT INTO provider_usage (provider, period, used)
      SELECT candidates.provider, candidates.period, 1
      FROM (SELECT ? AS provider, ? AS period UNION ALL SELECT ?, ?) AS candidates
      CROSS JOIN counts
      WHERE counts.provider_used < ? AND counts.global_used < ?
        AND counts.provider_used >= ? AND counts.global_used >= ?
      ON CONFLICT(provider, period) DO UPDATE SET used = provider_usage.used + 1
      RETURNING provider`)
      .bind(provider, providerPeriod, globalProvider, testKey,
        provider, providerPeriod, globalProvider, testKey, providerCap, testCap,
        floors.provider ?? 0, floors.test ?? 0).all();
    return result?.results?.length === 2;
  }

  async cached(asin, now = Date.now()) {
    const row = await this.db.prepare(`SELECT payload FROM listing_cache
      WHERE asin = ? AND marketplace = 'US' AND postal_code = '10001' AND expires_at > ?`)
      .bind(asin, now).first();
    if (!row) return null;
    try { return JSON.parse(row.payload); } catch { return null; }
  }

  // Reuse source facts for up to 30 days after their original capture, but
  // never reuse an expired analysis. Re-analysis must not extend the source
  // lifetime: listingCapturedAt is set only by a successful provider lookup.
  async cachedSource(asin, now = Date.now()) {
    const row = await this.db.prepare(`SELECT payload FROM listing_cache
      WHERE asin = ? AND marketplace = 'US' AND postal_code = '10001'`)
      .bind(asin).first();
    if (!row) return null;
    try {
      const value = JSON.parse(row.payload);
      const captured = value.listingCapturedAt;
      if (!Number.isSafeInteger(captured) || captured > now || now - captured >= 30 * 24 * 60 * 60 * 1000) return null;
      const {analysis, ...source} = value;
      return source;
    } catch { return null; }
  }

  async saveCache(asin, payload, expiresAt) {
    // A report generated concurrently with creative enrichment can carry an
    // older copy of the listing. Preserve already-committed enrichment for
    // the same capture, with compare-and-swap to avoid lost concurrent writes.
    for(let i=0;i<5;i++) {
      const row=await this.db.prepare(`SELECT payload FROM listing_cache WHERE asin=? AND marketplace='US' AND postal_code='10001'`).bind(asin).first();
      let value=payload;
      if(row){
        let old=null; try { old=JSON.parse(row.payload); } catch {}
        if(old){
        const before=old.creativeSupplement, incoming=payload.creativeSupplement;
        if(Number.isFinite(old.listingCapturedAt) && Number.isFinite(payload.listingCapturedAt) && old.listingCapturedAt>payload.listingCapturedAt) throw new Error('Newer source already saved');
        if(old.listingCapturedAt===payload.listingCapturedAt && old.supplementText && old.supplementText!==payload.supplementText && payload.analysis) throw new Error('Source changed during analysis');
        const newerCooldown=before?.status==='not_reserved'&&incoming?.status==='not_reserved'&&Number(before.retryAfter)>Number(incoming.retryAfter);
        const terminalBeatsCooldown=before&&before.status!=='not_reserved'&&incoming?.status==='not_reserved';
        if(before&&old.listingCapturedAt===payload.listingCapturedAt&&(!incoming||terminalBeatsCooldown||newerCooldown)) value={...fillGallery(payload,old),aPlus:old.aPlus,aPlusType:old.aPlusType,brandStory:old.brandStory,supplementText:old.supplementText,creativeSupplement:before};
      }}
      if(row){const result=await this.db.prepare(`UPDATE listing_cache SET payload=?,expires_at=? WHERE asin=? AND marketplace='US' AND postal_code='10001' AND payload=? RETURNING asin`).bind(JSON.stringify(value),expiresAt,asin,row.payload).first();if(result)return;}
      else {const result=await this.db.prepare(`INSERT INTO listing_cache (asin,marketplace,postal_code,payload,expires_at) VALUES (?,'US','10001',?,?) ON CONFLICT(asin,marketplace,postal_code) DO NOTHING RETURNING asin`).bind(asin,JSON.stringify(value),expiresAt).first();if(result)return;}
    }
    throw new Error('Cache contention');
  }

  // Update only creative evidence without extending expiration or losing a
  // concurrently saved analysis. Compare-and-swap retries on a concurrent
  // cache write, and refuses to merge onto a newly captured source.
  async mergeCreative(asin, originalCapture, supplement, now = Date.now()) {
    for (let i=0;i<4;i++) {
      const row=await this.db.prepare(`SELECT payload FROM listing_cache WHERE asin=? AND marketplace='US' AND postal_code='10001'`).bind(asin).first();
      if(!row) return null;
      let current;try{current=JSON.parse(row.payload)}catch{return null}
      if(current.listingCapturedAt!==originalCapture) return null;
      if(current.creativeSupplement && !(current.creativeSupplement.status==='not_reserved' && Number.isSafeInteger(current.creativeSupplement.retryAfter) && current.creativeSupplement.retryAfter<=now)) return current;
      const combine=(a,b)=>typeof b!=='boolean'?a:typeof a!=='boolean'?b:a===b?a:null;
      const verified=supplement.creativeSupplement?.provider==='rainforest' && supplement.creativeSupplement.status==='completed' && supplement.creativeSupplement.asinVerified===asin;
      const aPlus=combine(current.aPlus,supplement.aPlus);
      const supplementType=['basic','premium'].includes(supplement.aPlusType)?supplement.aPlusType:'unknown';
      const currentType=['basic','premium'].includes(current.aPlusType)?current.aPlusType:'unknown';
      const verifiedType=verified&&aPlus===true&&supplement.creativeSupplement.aPlus===true&&supplementType!=='unknown'&&supplement.creativeSupplement.aPlusType===supplementType;
      const type=verifiedType?(currentType==='unknown'||currentType===supplementType?supplementType:'unknown'):currentType;
      const next={...(verified?fillGallery(current,supplement):current),aPlus,aPlusType:type,brandStory:combine(current.brandStory,supplement.brandStory),supplementText:supplement.supplementText||current.supplementText||null,creativeSupplement:supplement.creativeSupplement};
      if(next.supplementText!==current.supplementText && next.supplementText)delete next.analysis;
      const updated=await this.db.prepare(`UPDATE listing_cache SET payload=? WHERE asin=? AND marketplace='US' AND postal_code='10001' AND payload=? RETURNING payload`).bind(JSON.stringify(next),asin,row.payload).first();
      if(updated) return next;
    }
    return null;
  }

  async beginJob(asin, now = Date.now()) {
    const row = await this.db.prepare(`INSERT INTO listing_jobs (asin, state, updated_at)
      VALUES (?, 'dispatching', ?) ON CONFLICT(asin) DO NOTHING RETURNING asin`)
      .bind(asin, now).first();
    return !!row;
  }

  // Analysis calls have a bounded timeout. Unlike a listing-provider dispatch,
  // an abandoned analysis can be retried after its lease expires. The token
  // prevents an older request from releasing a newer request's lease.
  async beginAnalysisJob(key, now = Date.now()) {
    if (!/^(?:analysis|fixture-analysis):[A-Z0-9]{10}$/.test(key)) throw new Error('Invalid analysis job');
    const token = crypto.randomUUID();
    const row = await this.db.prepare(`INSERT INTO listing_jobs (asin, state, snapshot_id, updated_at)
      VALUES (?, 'dispatching', ?, ?) ON CONFLICT(asin) DO UPDATE SET
      state='dispatching', snapshot_id=excluded.snapshot_id, updated_at=excluded.updated_at
      WHERE listing_jobs.state='dispatching' AND listing_jobs.updated_at < ? RETURNING snapshot_id`)
      .bind(key, token, now, now - 180000).first();
    return row?.snapshot_id === token ? token : null;
  }

  async finishAnalysisJob(key, token) {
    await this.db.prepare("DELETE FROM listing_jobs WHERE asin = ? AND state = 'dispatching' AND snapshot_id = ?")
      .bind(key, token).run();
  }

  async setJob(asin, state, snapshotId, now = Date.now()) {
    if (!['pending', 'uncertain'].includes(state)) throw new Error('Invalid job state');
    if (state === 'pending' && !snapshotId) throw new Error('A pending job needs its snapshot ID');
    await this.db.prepare(`UPDATE listing_jobs SET state = ?, snapshot_id = ?, updated_at = ? WHERE asin = ?`)
      .bind(state, snapshotId || null, now, asin).run();
  }

  async claimFailedSnapshot(asin, snapshotId, now = Date.now()) {
    const row = await this.db.prepare(`UPDATE listing_jobs SET state = 'dispatching', updated_at = ?
      WHERE asin = ? AND state = 'pending' AND snapshot_id = ? RETURNING asin`).bind(now, asin, snapshotId).first();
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

  async claimVisitorPair(ipKey, emailKey, asin, now = Date.now()) {
    // One statement claims both identifiers or neither. A matching claim is
    // idempotent, while either identifier claimed for another ASIN blocks it.
    const result = await this.db.prepare(`INSERT INTO visitor_allowance (identity_key, asin, created_at)
      SELECT candidate.identity_key, ?, ? FROM (SELECT ? AS identity_key UNION SELECT ?) AS candidate
      WHERE NOT EXISTS (SELECT 1 FROM visitor_allowance WHERE identity_key IN (?, ?) AND asin <> ?)
      ON CONFLICT(identity_key) DO UPDATE SET asin = excluded.asin
      WHERE visitor_allowance.asin = excluded.asin RETURNING identity_key`)
      .bind(asin, now, ipKey, emailKey, ipKey, emailKey, asin).all();
    return result.results?.length === 2;
  }
}
