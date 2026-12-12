// Development-only helpers. Every route returns 404 unless the dev auth bypass
// is allowed (ENVIRONMENT=development AND a localhost request).
import { Hono } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import type { AppEnv } from "../types";
import { isDevBypassAllowed } from "../lib/auth";
import { runDailyJob } from "../cron";

export const devApi = new Hono<AppEnv>();

devApi.use("*", async (c, next) => {
  if (!isDevBypassAllowed(c)) return c.notFound();
  await next();
});

/** Switch the fake Access user, e.g. GET /api/dev/login-as?email=staff@example.com */
devApi.get("/login-as", (c) => {
  const email = c.req.query("email");
  if (email) setCookie(c, "cf_dev_user", email.toLowerCase(), { path: "/", httpOnly: true, sameSite: "Lax" });
  else deleteCookie(c, "cf_dev_user", { path: "/" });
  return c.redirect(c.req.query("next") ?? "/admin");
});

devApi.get("/users", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT email, name, role, is_active FROM users ORDER BY role, email").all();
  return c.json({ users: results });
});

/**
 * Run the nightly job now, optionally with the clock moved forward, e.g.
 * POST /api/dev/run-daily?days=36. Local development only (see the guard above).
 */
devApi.post("/run-daily", async (c) => {
  const days = Number(c.req.query("days") ?? 0);
  if (!Number.isFinite(days) || Math.abs(days) > 3650) return c.json({ error: "invalid" }, 400);
  const at = Date.now() + days * 86_400_000;
  const report = await runDailyJob(c.env, at);
  return c.json({ at: new Date(at).toISOString(), ...report });
});
