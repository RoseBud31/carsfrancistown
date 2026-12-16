// carsfrancistown.com Worker: serves the React app (static assets) and the API.
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "./types";
import { isDevBypassAllowed, resolveUser } from "./lib/auth";
import { adminBlockedPage } from "./lib/admin-page";
import { publicApi } from "./routes/public";
import { adminApi } from "./routes/admin";
import { devApi } from "./routes/dev";
import { images } from "./routes/images";
import { runDailyJob } from "./cron";
import { loadSettings, settingsFor } from "./lib/site-settings";
import { injectAdminIcons, injectPage, manifest } from "./lib/html-inject";
import { buildPage, type ApiFetch } from "./lib/seo-page";
import { cacheKey, execCtx, forBrowser, fromCache, getVersions, toCache } from "./lib/edge-cache";
import { seoFiles, siteUrl } from "./routes/seo-files";
import { chatApi } from "./routes/chat";
import { securityHeaders, wwwRedirect } from "./lib/security-headers";

const app = new Hono<AppEnv>();

app.use("*", securityHeaders());
app.use("*", wwwRedirect());

app.get("/api/health", async (c) => {
  const row = await c.env.DB.prepare("SELECT value FROM app_meta WHERE key = 'data_version'").first<{ value: number }>();
  return c.json({ ok: true, db: row != null, time: new Date().toISOString() });
});

app.route("/api/public", publicApi);
app.route("/api/admin", adminApi);
app.route("/api/chat", chatApi);
app.route("/api/dev", devApi);
app.route("/img", images);
app.route("/", seoFiles);

app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

// The dashboard's HTML. Only active dashboard users get the app; anyone else
// gets a plain 403 page that says to ask the owner (brief 4.1).
async function adminPage(c: Context<AppEnv>) {
  const r = await resolveUser(c);
  if (r.kind !== "user") {
    let devUsers: string[] | undefined;
    if (isDevBypassAllowed(c)) {
      const { results } = await c.env.DB.prepare("SELECT email FROM users ORDER BY role, email").all<{ email: string }>();
      devUsers = [...results.map((u) => u.email), "stranger@example.com"];
    }
    return adminBlockedPage(r.kind === "denied" ? { status: 403, email: r.email, devUsers } : { status: 401, devUsers });
  }
  const [res, { settings }] = await Promise.all([c.env.ASSETS.fetch(c.req.raw), loadSettings(c.env.DB)]);
  const out = new Response(injectAdminIcons(res, settings).body, res);
  out.headers.delete("content-length");
  out.headers.set("cache-control", "no-store");
  out.headers.set("x-robots-tag", "noindex");
  return out;
}
app.get("/admin", adminPage);
app.get("/admin/*", adminPage);

app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  console.error(err);
  return c.json({ error: "server_error" }, 500);
});

app.get("/manifest.webmanifest", async (c) => {
  const { settings } = await loadSettings(c.env.DB);
  return c.body(JSON.stringify(manifest(settings)), 200, { "content-type": "application/manifest+json", "cache-control": "no-cache" });
});

// Everything else: the built React app (SPA fallback to index.html). Each
// public page is built on the way out (lib/seo-page.ts): status code, meta,
// JSON-LD, a crawlable copy of the content and the page's data, with the
// Owner's theme and settings (lib/html-inject.ts). Edge-cached by URL, the
// settings and data versions, and the build (index.html's ETag).
app.all("*", async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  if (c.req.method !== "GET" || !(res.headers.get("content-type") ?? "").includes("text/html")) return res;

  const url = new URL(c.req.url);
  const v = await getVersions(c.env.DB);
  const key = cacheKey(url, "html", [v.settings, v.data, res.headers.get("etag") ?? ""]);
  const hit = await fromCache(key);
  if (hit) return forBrowser(hit, "HIT");

  // The page's data comes from the public API itself, so it matches what the app would fetch.
  const ip = c.req.header("cf-connecting-ip");
  const api: ApiFetch = async (path) => {
    const r = await app.request(new URL(path, url).toString(), { headers: { accept: "application/json", ...(ip ? { "cf-connecting-ip": ip } : {}) } }, c.env, execCtx(c));
    return { code: r.status, body: await r.json().catch(() => null) };
  };
  const loaded = await settingsFor(c.env.DB, v.settings);
  const page = await buildPage(url, loaded.settings, siteUrl(c), api);
  if (page.redirect) return c.redirect(page.redirect, 301);

  const out = injectPage(res, loaded, page, { pageUrl: `${siteUrl(c)}${url.pathname}${url.search}`, chatReady: Boolean(c.env.AI_API_KEY) || Boolean(loaded.aiKeySaved) });
  toCache(execCtx(c), key, out);
  return forBrowser(out, "MISS");
});

export default {
  fetch: app.fetch,
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runDailyJob(env, controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
