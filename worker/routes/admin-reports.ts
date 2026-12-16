// Reports (brief 8.6). Staff get the monthly totals; the Owner also gets the
// split by dealer, the most viewed adverts and chat use. Every table can be
// downloaded as CSV. Months are Botswana months (UTC+2, no daylight saving).
import { Hono } from "hono";
import type { AppEnv } from "../types";
import { requirePermission } from "../lib/auth";
import { can } from "../../src/shared/permissions";
import { now } from "../lib/db";

export const reportsApi = new Hono<AppEnv>();
reportsApi.use("*", requirePermission("reports.basic"));

const OFFSET_MS = 2 * 60 * 60 * 1000; // Africa/Gaborone
const MONTH_SQL = `strftime('%Y-%m', (at + ${OFFSET_MS}) / 1000, 'unixepoch')`;

export interface MonthRow {
  month: string;
  posted: number;
  renewed: number;
  expired: number;
  binned: number;
  /** Browsers that opened the site, counted once a day each (so a person on two days counts twice). */
  visitors: number;
}

/** The last n Botswana months, oldest first, and the moment the first one began. */
export function period(n: number, t: number): { months: string[]; since: number } {
  const local = new Date(t + OFFSET_MS);
  let y = local.getUTCFullYear();
  let m = local.getUTCMonth(); // 0-based
  const months: string[] = [];
  for (let i = 0; i < n; i++) {
    months.unshift(`${y}-${String(m + 1).padStart(2, "0")}`);
    if (--m < 0) {
      m = 11;
      y--;
    }
  }
  const [fy, fm] = months[0].split("-").map(Number);
  return { months, since: Date.UTC(fy, fm - 1, 1) - OFFSET_MS };
}

function monthsParam(v: string | undefined): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 24 ? n : 12;
}

async function monthly(db: D1Database, months: string[], since: number): Promise<MonthRow[]> {
  const [events, visits] = await db.batch([
    db.prepare(`SELECT ${MONTH_SQL} AS month, kind, count(*) AS n FROM listing_events WHERE at >= ? GROUP BY month, kind`).bind(since),
    db.prepare("SELECT substr(day, 1, 7) AS month, sum(visitors) AS n FROM site_visits WHERE day >= ? GROUP BY month").bind(`${months[0]}-01`),
  ]);
  const rows = new Map(months.map((m) => [m, { month: m, posted: 0, renewed: 0, expired: 0, binned: 0, visitors: 0 }]));
  for (const r of events.results as { month: string; kind: "posted" | "renewed" | "expired" | "binned"; n: number }[]) {
    const row = rows.get(r.month);
    if (row) row[r.kind] = r.n;
  }
  for (const r of visits.results as { month: string; n: number }[]) {
    const row = rows.get(r.month);
    if (row) row.visitors = r.n;
  }
  return [...rows.values()];
}

async function full(db: D1Database, months: string[], since: number, t: number) {
  const [dealers, viewed, chat] = await db.batch([
    db
      .prepare(
        `SELECT COALESCE(d.name, 'Deleted dealer') AS dealer,
                sum(e.kind = 'posted') AS posted, sum(e.kind = 'renewed') AS renewed,
                sum(e.kind = 'expired') AS expired, sum(e.kind = 'binned') AS binned,
                (SELECT count(*) FROM listings l WHERE l.dealer_id = e.dealer_id AND l.status = 'active' AND l.expires_at > ?) AS live_now
           FROM listing_events e LEFT JOIN dealers d ON d.id = e.dealer_id
          WHERE e.at >= ? GROUP BY e.dealer_id ORDER BY posted DESC, renewed DESC, dealer`,
      )
      .bind(t, since),
    db
      .prepare(
        `SELECT l.stock_number, l.title, d.name AS dealer,
                CASE WHEN l.status = 'active' AND l.expires_at > ? THEN 'Live' ELSE 'Expired' END AS status,
                sum(v.views) AS views, l.views AS all_time
           FROM listing_views v JOIN listings l ON l.id = v.listing_id JOIN dealers d ON d.id = l.dealer_id
          WHERE v.month >= ? GROUP BY v.listing_id ORDER BY views DESC, l.stock_number LIMIT 20`,
      )
      .bind(t, months[0]),
    db.prepare("SELECT substr(day, 1, 7) AS month, sum(messages) AS messages FROM chat_usage WHERE day >= ? GROUP BY month").bind(`${months[0]}-01`),
  ]);
  const chatBy = new Map((chat.results as { month: string; messages: number }[]).map((r) => [r.month, r.messages]));
  return {
    dealers: dealers.results as { dealer: string; posted: number; renewed: number; expired: number; binned: number; live_now: number }[],
    top_viewed: viewed.results as { stock_number: string; title: string; dealer: string; status: string; views: number; all_time: number }[],
    chat: months.map((m) => ({ month: m, messages: chatBy.get(m) ?? 0 })),
  };
}

reportsApi.get("/", async (c) => {
  const db = c.env.DB;
  const t = now();
  const { months, since } = period(monthsParam(c.req.query("months")), t);
  const isFull = can(c.get("user").role, "reports.full");
  const [byMonth, extra] = await Promise.all([monthly(db, months, since), isFull ? full(db, months, since, t) : null]);
  return c.json({ months: byMonth, full: extra });
});

/** A CSV cell. Text that a spreadsheet would run as a formula gets a leading quote. */
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

reportsApi.get("/csv", async (c) => {
  const db = c.env.DB;
  const t = now();
  const kind = c.req.query("kind");
  const { months, since } = period(monthsParam(c.req.query("months")), t);
  let body: string;
  if (kind === "monthly") {
    const rows = await monthly(db, months, since);
    body = csv(["Month", "Posted", "Renewed", "Expired", "Moved to bin"], rows.map((r) => [r.month, r.posted, r.renewed, r.expired, r.binned]));
  } else if (kind === "visitors") {
    const rows = await monthly(db, months, since);
    body = csv(["Month", "Visitors"], rows.map((r) => [r.month, r.visitors]));
  } else if (kind === "dealers" || kind === "views" || kind === "chat") {
    if (!can(c.get("user").role, "reports.full")) return c.json({ error: "forbidden", message: "Only the owner can download this report." }, 403);
    const f = await full(db, months, since, t);
    body =
      kind === "dealers"
        ? csv(["Dealer", "Posted", "Renewed", "Expired", "Moved to bin", "Live now"], f.dealers.map((r) => [r.dealer, r.posted, r.renewed, r.expired, r.binned, r.live_now]))
        : kind === "views"
          ? csv(["Stock number", "Advert", "Dealer", "Status", "Views in period", "Views all time"], f.top_viewed.map((r) => [r.stock_number, r.title, r.dealer, r.status, r.views, r.all_time]))
          : csv(["Month", "Chat messages"], f.chat.map((r) => [r.month, r.messages]));
  } else return c.json({ error: "not_found" }, 404);
  const name = `carsfrancistown-${kind}-${months[0]}-to-${months[months.length - 1]}.csv`;
  return c.body(body, 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"` });
});
