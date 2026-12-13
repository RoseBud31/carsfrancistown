// Reports (brief 8.6): the database records each advert's posting, renewal
// and expiry itself; reports total them by Botswana month and by dealer;
// staff get only the basic report; views are counted per month; CSVs are safe
// to open in a spreadsheet.
import { beforeEach, describe, expect, it } from "vitest";
import { adminApi } from "./admin";
import { publicApi } from "./public";
import { csvCell, period } from "./admin-reports";
import { fakeD1 } from "../test/fake-env";
import { expireDue, moveToBin, renewListings } from "../lib/lifecycle";

const DAY = 86_400_000;
let env: Record<string, unknown> & { DB: ReturnType<typeof fakeD1> };
const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;

function insert(id: number, stock: string, publishedAt: number, expiresAt: number) {
  env.DB.sqlite
    .prepare(
      `INSERT INTO listings (id, stock_number, type, dealer_id, title, price, status, published_at, last_listed_at, expires_at, created_at, updated_at)
       VALUES (?, ?, 'vehicle_sale', 1, 'Toyota Hilux', 100000, 'active', ?, ?, ?, ?, ?)`,
    )
    .run(id, stock, publishedAt, publishedAt, expiresAt, publishedAt, publishedAt);
}
const events = () => env.DB.sqlite.prepare("SELECT stock_number, kind FROM listing_events ORDER BY id").all();

beforeEach(() => {
  env = { DB: fakeD1(), ENVIRONMENT: "development", OWNER_EMAIL: "owner@example.com", DEV_AUTH_EMAIL: "owner@example.com" };
  env.DB.sqlite.exec(`
    INSERT INTO users (email, name, role, is_active, created_at) VALUES ('owner@example.com', 'O', 'owner', 1, 0), ('staff@example.com', 'S', 'staff', 1, 0);
    INSERT INTO dealers (id, slug, name, type, phone_1, created_at, updated_at) VALUES (1, 'kgosi', 'Kgosi Motors', 'car_dealer', '+26771234567', 0, 0);
  `);
});

const get = (path: string, who = "owner@example.com") => adminApi.request(`http://localhost${path}`, { headers: { cookie: `cf_dev_user=${who}` } }, env, ctx);

describe("advert events", () => {
  it("are recorded by the database for posting, renewing, binning and expiring", async () => {
    const t = Date.UTC(2026, 10, 10);
    insert(1, "CF-00001", t, t + 35 * DAY);
    insert(2, "CF-00002", t, t + 35 * DAY);
    insert(3, "CF-00003", t, t + 1 * DAY);
    await renewListings(env.DB, [1], { now: t + DAY, advertDays: 35, userId: null });
    await moveToBin(env.DB, [2], { now: t + DAY, graceDays: 14, userId: null });
    await expireDue(env.DB, { now: t + 2 * DAY, graceDays: 14 });
    // A view count change is not an event.
    env.DB.sqlite.exec("UPDATE listings SET views = views + 1");
    expect(events()).toEqual([
      { stock_number: "CF-00001", kind: "posted" },
      { stock_number: "CF-00002", kind: "posted" },
      { stock_number: "CF-00003", kind: "posted" },
      { stock_number: "CF-00001", kind: "renewed" },
      { stock_number: "CF-00002", kind: "binned" },
      { stock_number: "CF-00003", kind: "expired" },
    ]);
    // Restoring from the bin counts as a renewal.
    await renewListings(env.DB, [2], { now: t + 3 * DAY, advertDays: 35, userId: null });
    expect(events().at(-1)).toEqual({ stock_number: "CF-00002", kind: "renewed" });
  });
});

describe("reports", () => {
  it("groups by Botswana month: 23:30 UTC on the last day of a month counts in the next", async () => {
    const { months, since } = period(3, Date.UTC(2026, 11, 12));
    expect(months).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(since).toBe(Date.UTC(2026, 9, 1) - 2 * 3600_000);

    insert(1, "CF-00001", Date.UTC(2026, 10, 30, 23, 30), Date.now() + 30 * DAY); // 1 Dec 01:30 in Gaborone
    insert(2, "CF-00002", Date.UTC(2026, 10, 15), Date.now() + 30 * DAY);
    const r = await get(`/reports?months=24`);
    expect(r.status).toBe(200);
    const body = (await r.json()) as { months: { month: string; posted: number }[]; full: { dealers: { dealer: string; posted: number; live_now: number }[] } };
    const byMonth = Object.fromEntries(body.months.map((m) => [m.month, m.posted]));
    expect(byMonth["2026-11"]).toBe(1);
    expect(byMonth["2026-12"]).toBe(1);
    expect(body.full.dealers).toEqual([expect.objectContaining({ dealer: "Kgosi Motors", posted: 2, live_now: 2 })]);
  });

  it("staff get the monthly report only; the dealer, views and chat reports are the owner's", async () => {
    const r = await get("/reports", "staff@example.com");
    expect(((await r.json()) as { full: unknown }).full).toBeNull();
    expect((await get("/reports/csv?kind=monthly", "staff@example.com")).status).toBe(200);
    for (const kind of ["dealers", "views", "chat"]) expect((await get(`/reports/csv?kind=${kind}`, "staff@example.com")).status).toBe(403);
    expect((await get("/reports/csv?kind=dealers")).status).toBe(200);
  });

  it("downloads CSV that spreadsheets won't run as formulas", async () => {
    env.DB.sqlite.exec(`UPDATE dealers SET name = '=HYPERLINK("http://evil")'`);
    insert(1, "CF-00001", Date.now(), Date.now() + 30 * DAY);
    const r = await get("/reports/csv?kind=dealers");
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(r.headers.get("content-disposition")).toMatch(/attachment; filename="carsfrancistown-dealers-.*\.csv"/);
    expect(await r.text()).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("+267 71")).toBe("'+267 71");
    expect(csvCell(12)).toBe("12");
  });
});

describe("advert views", () => {
  const view = (stock: string, origin = "http://localhost") => publicApi.request(`http://localhost/views/${stock}`, { method: "POST", headers: { origin } }, env, ctx);

  it("counts views of live adverts per month, from this site only", async () => {
    insert(1, "CF-00001", Date.now(), Date.now() + 30 * DAY);
    expect((await view("CF-00001")).status).toBe(204);
    expect((await view("CF-00001")).status).toBe(204);
    expect((await view("CF-00001", "https://elsewhere.example")).status).toBe(403);
    expect((await view("not-a-stock")).status).toBe(400);
    expect(env.DB.sqlite.prepare("SELECT views FROM listings").get()).toEqual({ views: 2 });
    expect(env.DB.sqlite.prepare("SELECT views FROM listing_views").get()).toEqual({ views: 2 });

    const top = ((await (await get("/reports")).json()) as { full: { top_viewed: { stock_number: string; views: number }[] } }).full.top_viewed;
    expect(top).toEqual([expect.objectContaining({ stock_number: "CF-00001", views: 2 })]);
  });

  it("ignores adverts that aren't live", async () => {
    insert(1, "CF-00001", Date.now(), Date.now() + 30 * DAY);
    env.DB.sqlite.exec("UPDATE listings SET status = 'expired'");
    await view("CF-00001");
    expect(env.DB.sqlite.prepare("SELECT count(*) AS n FROM listing_views").get()).toEqual({ n: 0 });
  });
});
