// Advert lifecycle (brief 5): renew, move to bin, delete permanently, and the
// nightly expire + purge. Every function takes `now`, so tests can run the
// whole life of an advert on a simulated clock.
//
//   active --(expires_at reached / Move to bin)--> expired, purge_at = now + grace
//   expired --(Restore & renew)--> active, +advertDays from now
//   expired --(purge_at reached / Delete permanently)--> purged: R2 photos, then rows
import { DAY_MS } from "../../src/shared/constants";
import { auditStmt, bumpVersionStmt } from "./db";
import { purgeListings } from "./r2";

const marks = (n: number) => Array.from({ length: n }, () => "?").join(",");
const listStocks = (s: string[], max = 20) => (s.length > max ? `${s.slice(0, max).join(", ")} and ${s.length - max} more` : s.join(", "));

/** Ids in chunks small enough for D1's 100-parameter limit. */
function chunks<T>(xs: T[], size = 90): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

export interface Renewed {
  id: number;
  stock_number: string;
  expires_at: number;
  was_expired: boolean;
}

/**
 * Renew adverts. Live ones gain advertDays on top of their current expiry;
 * expired ones (in the bin) come back live for advertDays from now.
 */
export async function renewListings(db: D1Database, ids: number[], opts: { now: number; advertDays: number; userId: number | null }): Promise<Renewed[]> {
  const { now, advertDays, userId } = opts;
  const add = advertDays * DAY_MS;
  const out: Renewed[] = [];
  for (const part of chunks([...new Set(ids)])) {
    const [res] = await db.batch([
      db
        .prepare(
          `UPDATE listings SET
             expires_at = CASE WHEN status = 'active' AND expires_at > ? THEN expires_at + ? ELSE ? END,
             status = 'active', renewed_at = ?, last_listed_at = ?, expired_at = NULL, purge_at = NULL, updated_by = ?, updated_at = ?
           WHERE id IN (${marks(part.length)}) AND status IN ('active', 'expired')
           RETURNING id, stock_number, expires_at`,
        )
        .bind(now, add, now + add, now, now, userId, now, ...part),
      bumpVersionStmt(db, "data_version"),
    ]);
    // Renewed from the bin means the new expiry is exactly now + add (a live one's is later).
    for (const r of res.results as { id: number; stock_number: string; expires_at: number }[]) {
      out.push({ id: r.id, stock_number: r.stock_number, expires_at: r.expires_at, was_expired: r.expires_at === now + add });
    }
  }
  if (out.length) {
    const restored = out.filter((r) => r.was_expired).map((r) => r.stock_number);
    const early = out.filter((r) => !r.was_expired).map((r) => r.stock_number);
    const notes = [restored.length ? `restored ${listStocks(restored)}` : "", early.length ? `renewed early ${listStocks(early)}` : ""].filter(Boolean);
    await auditStmt(db, { userId, action: "listing_renew", entity: "listing", entityId: out.length === 1 ? out[0].stock_number : null, summary: `Renewed ${out.length} for ${advertDays} days: ${notes.join("; ")}` }).run();
  }
  return out;
}

/** Move live adverts to the bin: hidden at once, deleted for good after the grace period. */
export async function moveToBin(db: D1Database, ids: number[], opts: { now: number; graceDays: number; userId: number | null }): Promise<string[]> {
  const { now, graceDays, userId } = opts;
  const stocks: string[] = [];
  for (const part of chunks([...new Set(ids)])) {
    const [res] = await db.batch([
      db
        .prepare(
          `UPDATE listings SET status = 'expired', expired_at = ?, purge_at = ?, updated_by = ?, updated_at = ?
           WHERE id IN (${marks(part.length)}) AND status = 'active' RETURNING stock_number`,
        )
        .bind(now, now + graceDays * DAY_MS, userId, now, ...part),
      bumpVersionStmt(db, "data_version"),
    ]);
    stocks.push(...(res.results as { stock_number: string }[]).map((r) => r.stock_number));
  }
  if (stocks.length) {
    await auditStmt(db, { userId, action: "listing_bin", entity: "listing", entityId: stocks.length === 1 ? stocks[0] : null, summary: `Moved to the bin: ${listStocks(stocks)}` }).run();
  }
  return stocks;
}

/** Delete adverts for good, now. Only ones that are already expired or in the bin. */
export async function purgeNow(db: D1Database, bucket: R2Bucket, ids: number[], opts: { now: number; userId: number | null; origin?: string }): Promise<string[]> {
  const rows: { id: number; stock_number: string }[] = [];
  for (const part of chunks([...new Set(ids)])) {
    const { results } = await db
      .prepare(`SELECT id, stock_number FROM listings WHERE id IN (${marks(part.length)}) AND (status <> 'active' OR expires_at <= ?)`)
      .bind(...part, opts.now)
      .all<{ id: number; stock_number: string }>();
    rows.push(...results);
  }
  if (!rows.length) return [];
  await purgeListings(db, bucket, rows.map((r) => r.id), opts.origin);
  const stocks = rows.map((r) => r.stock_number);
  await db.batch([
    auditStmt(db, { userId: opts.userId, action: "listing_purge", entity: "listing", entityId: stocks.length === 1 ? stocks[0] : null, summary: `Deleted for good: ${listStocks(stocks)}` }),
    bumpVersionStmt(db, "data_version"),
  ]);
  return stocks;
}

// ---------------------------------------------------------------------------
// Nightly job. Batched, idempotent and safe to re-run: each step only touches
// rows still in the state it looks for.

const EXPIRE_BATCH = 200;
const PURGE_BATCH = 50;
const MAX_BATCHES = 20; // stay well inside the CPU limit; anything left waits for tomorrow

/** Active adverts past their expiry move to the bin. */
export async function expireDue(db: D1Database, opts: { now: number; graceDays: number }): Promise<string[]> {
  const { now, graceDays } = opts;
  const stocks: string[] = [];
  for (let i = 0; i < MAX_BATCHES; i++) {
    const res = await db
      .prepare(
        // The grace period counts from the moment it expired (what the bin has
        // been showing), but always leaves at least a day in the bin in case
        // the job didn't run for a while.
        `UPDATE listings SET status = 'expired', expired_at = expires_at, purge_at = MAX(expires_at + ?, ?), updated_at = ?
         WHERE id IN (SELECT id FROM listings WHERE status = 'active' AND expires_at <= ? ORDER BY expires_at LIMIT ${EXPIRE_BATCH})
         RETURNING stock_number`,
      )
      .bind(graceDays * DAY_MS, now + DAY_MS, now, now)
      .all<{ stock_number: string }>();
    stocks.push(...res.results.map((r) => r.stock_number));
    if (res.results.length < EXPIRE_BATCH) break;
  }
  if (stocks.length) {
    await db.batch([
      auditStmt(db, { userId: null, action: "listing_expire", entity: "listing", summary: `Expired ${stocks.length}: ${listStocks(stocks)}` }),
      bumpVersionStmt(db, "data_version"),
    ]);
  }
  return stocks;
}

/** Adverts whose grace period has ended are deleted for good, photos first. */
export async function purgeDue(db: D1Database, bucket: R2Bucket, opts: { now: number }): Promise<string[]> {
  const stocks: string[] = [];
  for (let i = 0; i < MAX_BATCHES; i++) {
    const { results } = await db
      .prepare(`SELECT id, stock_number FROM listings WHERE status <> 'active' AND purge_at IS NOT NULL AND purge_at <= ? ORDER BY purge_at LIMIT ${PURGE_BATCH}`)
      .bind(opts.now)
      .all<{ id: number; stock_number: string }>();
    if (!results.length) break;
    await purgeListings(db, bucket, results.map((r) => r.id));
    stocks.push(...results.map((r) => r.stock_number));
    if (results.length < PURGE_BATCH) break;
  }
  if (stocks.length) {
    await db.batch([
      auditStmt(db, { userId: null, action: "listing_purge", entity: "listing", summary: `Deleted for good after the grace period: ${listStocks(stocks)}` }),
      bumpVersionStmt(db, "data_version"),
    ]);
  }
  return stocks;
}

/** Audit entries older than 180 days are removed. */
export async function trimAudit(db: D1Database, now: number): Promise<number> {
  const r = await db.prepare("DELETE FROM audit_log WHERE created_at < ?").bind(now - 180 * DAY_MS).run();
  return r.meta.changes ?? 0;
}
