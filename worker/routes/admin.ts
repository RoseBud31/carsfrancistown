// Dashboard API. Every route here runs behind requireUser, and each route that
// isn't open to every dashboard user adds requirePermission. The UI hides what
// a role can't do, but these checks are what enforce it.
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import type { AppEnv } from "../types";
import { requirePermission, requireUser } from "../lib/auth";
import { getSystemSettings } from "../lib/settings";
import { now } from "../lib/db";
import { DAY_MS } from "../../src/shared/constants";
import { botswanaDay } from "../../src/shared/format";
import { usersApi } from "./admin-users";
import { dealersApi } from "./admin-dealers";
import { listingsApi } from "./admin-listings";
import { uploadsApi } from "./admin-uploads";
import { settingsApi } from "./admin-settings";
import { pagesApi } from "./admin-pages";
import { listsApi } from "./admin-lists";
import { reportsApi } from "./admin-reports";
import { aiKeyApi } from "./admin-ai-key";

export const adminApi = new Hono<AppEnv>();

// Never cache dashboard responses anywhere.
adminApi.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});
// Refuse cross-site form posts. Bodies must also be JSON (lib/validate.ts).
adminApi.use("*", csrf());
// csrf() only checks form-style posts. Also refuse any write whose Origin is
// another site, whatever its content type (browsers always send Origin on these).
adminApi.use("*", async (c, next) => {
  const origin = c.req.header("origin");
  if (origin && !["GET", "HEAD", "OPTIONS"].includes(c.req.method) && origin !== new URL(c.req.url).origin) {
    return c.json({ error: "forbidden", message: "Cross-site request refused." }, 403);
  }
  await next();
});
adminApi.use("*", requireUser);

adminApi.get("/me", async (c) => {
  const s = await getSystemSettings(c.env.DB);
  return c.json({ user: c.get("user"), lifecycle: { advertDays: s.advertDays, graceDays: s.graceDays, expiringSoonDays: s.expiringSoonDays } });
});

/** Home screen (brief 8.1): counts and recent activity. Owners see everyone's activity, staff their own. */
adminApi.get("/home", async (c) => {
  const db = c.env.DB;
  const me = c.get("user");
  const t = now();
  const s = await getSystemSettings(db);
  const today = botswanaDay(t);
  const [byType, other, visits, activity] = await db.batch([
    db.prepare("SELECT type, count(*) AS n FROM listings WHERE status = 'active' AND expires_at > ? GROUP BY type").bind(t),
    db
      .prepare(
        `SELECT
           (SELECT count(*) FROM listings WHERE status = 'active' AND expires_at > ?1 AND expires_at <= ?2) AS expiring,
           (SELECT count(*) FROM listings WHERE status = 'expired' OR (status = 'active' AND expires_at <= ?1)) AS bin,
           (SELECT count(*) FROM dealers WHERE is_active = 1) AS dealers`,
      )
      .bind(t, t + s.expiringSoonDays * DAY_MS),
    // Visitors: browsers counted once a Botswana day (see /api/public/visit).
    db
      .prepare(
        `SELECT coalesce((SELECT visitors FROM site_visits WHERE day = ?1), 0) AS today,
                coalesce((SELECT sum(visitors) FROM site_visits WHERE day >= ?2 AND day <= ?1), 0) AS month`,
      )
      .bind(today, `${today.slice(0, 7)}-01`),
    me.role === "owner"
      ? db.prepare(
          `SELECT a.id, a.action, a.summary, a.created_at, COALESCE(NULLIF(u.name, ''), u.email, 'Nightly job') AS who
             FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 8`,
        )
      : db
          .prepare("SELECT id, action, summary, created_at, 'You' AS who FROM audit_log WHERE user_id = ? ORDER BY id DESC LIMIT 8")
          .bind(me.id),
  ]);
  return c.json({
    by_type: Object.fromEntries((byType.results as { type: string; n: number }[]).map((r) => [r.type, r.n])),
    ...(other.results[0] as { expiring: number; bin: number; dealers: number }),
    visitors: visits.results[0] as { today: number; month: number },
    activity: activity.results,
  });
});

adminApi.route("/users", usersApi);
adminApi.route("/dealers", dealersApi);
adminApi.route("/listings", listingsApi);
adminApi.route("/uploads", uploadsApi);
adminApi.route("/settings", settingsApi);
adminApi.route("/ai-key", aiKeyApi);
adminApi.route("/reports", reportsApi);
adminApi.route("/pages", pagesApi);
adminApi.route("/lists", listsApi);

/** Audit log (Owner): newest first, 50 a page. ?before=<id> for the next page. */
adminApi.get("/audit", requirePermission("audit.view"), async (c) => {
  const before = Number(c.req.query("before"));
  const cursor = Number.isSafeInteger(before) && before > 0 ? before : Number.MAX_SAFE_INTEGER;
  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.action, a.entity, a.entity_id, a.summary, a.created_at, u.email AS user_email, u.name AS user_name
       FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.id < ? ORDER BY a.id DESC LIMIT 51`,
  )
    .bind(cursor)
    .all();
  const items = results.slice(0, 50);
  return c.json({ items, next: results.length > 50 ? items[items.length - 1].id : null });
});
