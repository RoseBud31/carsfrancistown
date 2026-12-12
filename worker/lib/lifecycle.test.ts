// Lifecycle tests (brief 5, Phase 4) on a simulated clock: real SQL on
// SQLite with the project's migrations, and an in-memory R2.
import { beforeEach, describe, expect, it } from "vitest";
import { DAY_MS } from "../../src/shared/constants";
import { daysLeft, purgeTime, renewedExpiry, shownStatus } from "../../src/shared/lifecycle";
import { fakeD1, fakeR2 } from "../test/fake-env";
import { expireDue, moveToBin, purgeDue, purgeNow, renewListings, trimAudit } from "./lifecycle";
import { runDailyJob } from "../cron";

const T0 = Date.UTC(2026, 11, 1, 8, 0); // 1 Dec 2026, 10:00 in Francistown
const days = (n: number) => n * DAY_MS;
const SETTINGS = { advertDays: 35, graceDays: 14 };

let db: ReturnType<typeof fakeD1>;
let r2: ReturnType<typeof fakeR2>;
let stock = 0;

beforeEach(async () => {
  db = fakeD1();
  r2 = fakeR2();
  stock = 0;
  db.sqlite.exec(`INSERT INTO users (id, email, name, role, created_at) VALUES (1, 'staff@example.com', 'Neo', 'staff', 0)`);
  db.sqlite.exec(`INSERT INTO dealers (id, slug, name, type, phone_1, created_at, updated_at) VALUES (1, 'kgosi', 'Kgosi Motors', 'car_dealer', '+26771234567', 0, 0)`);
});

/** Publishes an advert at `at` with `photos` photos in R2, as the create route does. */
async function publish(at: number, photos = 2): Promise<number> {
  const s = `CF-${String(++stock).padStart(5, "0")}`;
  const row = await db
    .prepare(
      `INSERT INTO listings (stock_number, type, dealer_id, title, price, status, published_at, last_listed_at, expires_at, created_by, created_at, updated_at)
       VALUES (?, 'vehicle_sale', 1, 'Toyota Hilux', 250000, 'active', ?, ?, ?, 1, ?, ?) RETURNING id`,
    )
    .bind(s, at, at, at + days(35), at, at)
    .first<{ id: number }>();
  const id = row!.id;
  for (let i = 0; i < photos; i++) {
    const full = `listings/${id}/p${i}-full.webp`;
    const thumb = `listings/${id}/p${i}-thumb.webp`;
    await r2.put(full, "x");
    await r2.put(thumb, "x");
    await db.prepare("INSERT INTO listing_photos (listing_id, key_full, key_thumb, width, height, sort_order) VALUES (?, ?, ?, 1600, 1200, ?)").bind(id, full, thumb, i).run();
  }
  return id;
}

const get = (id: number) =>
  db.prepare("SELECT status, expires_at, expired_at, purge_at, renewed_at, last_listed_at FROM listings WHERE id = ?").bind(id).first<{
    status: string; expires_at: number; expired_at: number | null; purge_at: number | null; renewed_at: number | null; last_listed_at: number;
  }>();
const photoRows = async (id: number) => ((await db.prepare("SELECT count(*) AS n FROM listing_photos WHERE listing_id = ?").bind(id).first<{ n: number }>())!.n);
const r2Keys = (id: number) => r2.keys().filter((k) => k.startsWith(`listings/${id}/`));
const audit = async () => (await db.prepare("SELECT action, summary FROM audit_log ORDER BY id").all<{ action: string; summary: string }>()).results;

/** Runs the nightly job with the clock at `at`. */
const nightly = (at: number) => runDailyJob({ DB: db, BUCKET: r2 } as unknown as Env, at);

describe("lifecycle maths", () => {
  it("renewing a live advert early adds the days to its current expiry", () => {
    const expires = T0 + days(5);
    expect(renewedExpiry("active", expires, T0, 35)).toBe(T0 + days(40));
  });
  it("renewing an expired advert counts from now", () => {
    expect(renewedExpiry("expired", T0 - days(3), T0, 35)).toBe(T0 + days(35));
    // Still marked active but past its expiry (the nightly job hasn't run yet): also from now.
    expect(renewedExpiry("active", T0 - 1, T0, 35)).toBe(T0 + days(35));
  });
  it("shows an advert as expired the moment it passes its expiry", () => {
    expect(shownStatus("active", T0 + 1, T0)).toBe("active");
    expect(shownStatus("active", T0, T0)).toBe("expired");
  });
  it("counts down the bin in whole days, rounding up", () => {
    expect(daysLeft(T0 + days(14), T0)).toBe(14);
    expect(daysLeft(T0 + days(13) + 1, T0)).toBe(14);
    expect(daysLeft(T0 + 1, T0)).toBe(1);
    expect(daysLeft(T0 - 5, T0)).toBe(0);
    expect(purgeTime(null, T0, 14)).toBe(T0 + days(14));
    expect(purgeTime(T0 + 5, T0, 14)).toBe(T0 + 5);
  });
});

describe("active → expired → restored", () => {
  it("moves through each state on time, keeping photos", async () => {
    const id = await publish(T0, 3);

    await nightly(T0 + days(34));
    expect((await get(id))!.status).toBe("active");

    // The day after expiry: in the bin, deleted for good 14 days after it expired.
    const expiry = T0 + days(35);
    await nightly(expiry + days(1) - 1);
    let l = (await get(id))!;
    expect(l.status).toBe("expired");
    expect(l.expired_at).toBe(expiry);
    expect(l.purge_at).toBe(expiry + days(14));

    // Restore 5 days into the grace period: live for 35 days from today.
    const restoreAt = expiry + days(5);
    const [r] = await renewListings(db, [id], { now: restoreAt, ...SETTINGS, userId: 1 });
    expect(r.was_expired).toBe(true);
    l = (await get(id))!;
    expect(l).toMatchObject({ status: "active", expires_at: restoreAt + days(35), expired_at: null, purge_at: null, renewed_at: restoreAt, last_listed_at: restoreAt });

    // Long after the old purge date it's still live, with every photo.
    await nightly(expiry + days(30));
    expect((await get(id))!.status).toBe("active");
    expect(await photoRows(id)).toBe(3);
    expect(r2Keys(id)).toHaveLength(6);

    const log = await audit();
    expect(log.map((a) => a.action)).toEqual(["listing_expire", "listing_renew"]);
    expect(log[1].summary).toContain("restored CF-00001");
  });
});

describe("active → expired → purged", () => {
  it("deletes the row, photo rows and every R2 object after the grace period", async () => {
    const id = await publish(T0, 4);
    const keep = await publish(T0 + days(10), 1); // a newer advert that must survive
    const expiry = T0 + days(35);

    await nightly(expiry + days(1));
    expect((await get(id))!.status).toBe("expired");

    // One minute before the purge time: still there.
    await nightly(expiry + days(14) - 60_000);
    expect(await get(id)).not.toBeNull();
    expect(r2Keys(id)).toHaveLength(8);

    // At the purge time: gone, photos first.
    const report = await nightly(expiry + days(14));
    expect(report.purged).toBe(1);
    expect(await get(id)).toBeNull();
    expect(await photoRows(id)).toBe(0);
    expect(r2Keys(id)).toEqual([]);

    // The other advert is untouched.
    expect(r2Keys(keep)).toHaveLength(2);
    expect((await get(keep))!.status).toBe("expired"); // its own 35 days ended on day 45
    expect((await audit()).some((a) => a.action === "listing_purge" && a.summary.includes("CF-00001"))).toBe(true);
  });

  it("is safe to run again: a second run changes nothing", async () => {
    await publish(T0);
    const at = T0 + days(50); // 15 days after expiry
    const first = await nightly(at);
    const second = await nightly(at);
    expect(first).toMatchObject({ expired: 1, purged: 0 });
    expect(second).toMatchObject({ expired: 0, purged: 0 });
    expect(await nightly(at + days(1))).toMatchObject({ expired: 0, purged: 1 });
    expect(await nightly(at + days(1))).toMatchObject({ expired: 0, purged: 0 });
  });

  it("gives an advert at least a day in the bin if the job hasn't run for weeks", async () => {
    const id = await publish(T0);
    await nightly(T0 + days(60)); // 25 days after expiry: already past expiry + grace
    expect(await get(id)).toMatchObject({ status: "expired", purge_at: T0 + days(61) });
  });
});

describe("renew early", () => {
  it("adds 35 days to the current expiry, not to today", async () => {
    const id = await publish(T0);
    const [r] = await renewListings(db, [id], { now: T0 + days(30), ...SETTINGS, userId: 1 });
    expect(r.was_expired).toBe(false);
    expect(r.expires_at).toBe(T0 + days(70));
    expect((await get(id))!.renewed_at).toBe(T0 + days(30));
    expect((await audit())[0].summary).toContain("renewed early CF-00001");
  });

  it("renews a dealer's live and expired adverts together", async () => {
    const live = await publish(T0 + days(20));
    const old = await publish(T0);
    const now = T0 + days(40); // `old` expired on day 35
    const out = await renewListings(db, [live, old], { now, ...SETTINGS, userId: 1 });
    expect(out).toHaveLength(2);
    expect((await get(live))!.expires_at).toBe(T0 + days(20 + 35 + 35));
    expect((await get(old))!.expires_at).toBe(now + days(35));
  });
});

describe("move to bin and delete permanently", () => {
  it("bins a live advert with a 14-day countdown", async () => {
    const id = await publish(T0);
    const now = T0 + days(3);
    expect(await moveToBin(db, [id], { now, graceDays: 14, userId: 1 })).toEqual(["CF-00001"]);
    expect(await get(id)).toMatchObject({ status: "expired", expired_at: now, purge_at: now + days(14) });
    // Binning twice does nothing more.
    expect(await moveToBin(db, [id], { now, graceDays: 14, userId: 1 })).toEqual([]);
  });

  it("deletes for good only adverts already in the bin, with their photos", async () => {
    const live = await publish(T0);
    const binned = await publish(T0);
    await moveToBin(db, [binned], { now: T0 + days(1), graceDays: 14, userId: 1 });

    const gone = await purgeNow(db, r2, [live, binned], { now: T0 + days(2), userId: 1 });
    expect(gone).toEqual(["CF-00002"]);
    expect(await get(binned)).toBeNull();
    expect(r2Keys(binned)).toEqual([]);
    expect((await get(live))!.status).toBe("active");
    expect(r2Keys(live)).toHaveLength(4);
  });

  it("can delete an advert that is past its expiry but not yet moved by the job", async () => {
    const id = await publish(T0);
    expect(await purgeNow(db, r2, [id], { now: T0 + days(36), userId: 1 })).toEqual(["CF-00001"]);
    expect(r2.keys()).toEqual([]);
  });
});

describe("nightly job", () => {
  it("works through more adverts than one batch", async () => {
    for (let i = 0; i < 450; i++) await publish(T0, 0);
    const r = await nightly(T0 + days(36));
    expect(r.expired).toBe(450);
    const n = await db.prepare("SELECT count(*) AS n FROM listings WHERE status = 'expired'").first<{ n: number }>();
    expect(n!.n).toBe(450);
  });

  it("removes photos uploaded but never saved, after a day", async () => {
    db.sqlite.exec(`INSERT INTO uploads (id, user_id, key_full, key_thumb, width, height, created_at)
      VALUES ('a', 1, 'uploads/a-full.webp', 'uploads/a-thumb.webp', 1, 1, ${T0}), ('b', 1, 'uploads/b-full.webp', 'uploads/b-thumb.webp', 1, 1, ${T0 + days(1)})`);
    for (const k of ["uploads/a-full.webp", "uploads/a-thumb.webp", "uploads/b-full.webp", "uploads/b-thumb.webp"]) await r2.put(k, "x");
    const r = await nightly(T0 + days(1) + 1);
    expect(r.uploads_removed).toBe(1);
    expect(r2.keys()).toEqual(["uploads/b-full.webp", "uploads/b-thumb.webp"]);
  });

  it("keeps the audit log for 180 days", async () => {
    db.sqlite.exec(`INSERT INTO audit_log (action, entity, created_at) VALUES ('old', 'x', ${T0 - days(181)}), ('new', 'x', ${T0 - days(179)})`);
    expect(await trimAudit(db, T0)).toBe(1);
    expect((await audit()).map((a) => a.action)).toEqual(["new"]);
  });

  it("uses the grace period from settings", async () => {
    db.sqlite.exec(`INSERT INTO settings (key, value, updated_at) VALUES ('system', '{"graceDays": 7}', 0)`);
    const id = await publish(T0);
    await nightly(T0 + days(35) + 1);
    expect((await get(id))!.purge_at).toBe(T0 + days(35 + 7));
  });

  it("expireDue on its own leaves live adverts alone", async () => {
    await publish(T0);
    expect(await expireDue(db, { now: T0 + days(35) - 1, graceDays: 14 })).toEqual([]);
    expect(await purgeDue(db, r2, { now: T0 + days(100) })).toEqual([]);
  });
});
