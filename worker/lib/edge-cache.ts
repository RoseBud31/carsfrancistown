// Edge cache (brief 11). Public API GETs, the server-built HTML and the
// sitemap are kept in the Cloudflare cache, keyed by URL + settings_version +
// data_version (and the build, for HTML). Every dashboard write bumps one of
// the versions, so the next request misses and builds fresh. Entries also
// expire after 5 minutes, because adverts end by the clock with no write.
import type { Context, MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";

export interface Versions {
  settings: number;
  data: number;
}

export async function getVersions(db: D1Database): Promise<Versions> {
  const { results } = await db
    .prepare("SELECT key, value FROM app_meta WHERE key IN ('settings_version', 'data_version')")
    .all<{ key: string; value: number }>();
  const m = new Map(results.map((r) => [r.key, r.value]));
  return { settings: m.get("settings_version") ?? 1, data: m.get("data_version") ?? 1 };
}

export const EDGE_TTL = 300;

/** The Workers cache, or null where there is none (unit tests). */
function edge(): Cache | null {
  const c = (globalThis as { caches?: { default?: Cache } }).caches;
  return c?.default ?? null;
}

/** Cache key: the request URL under /__edge/<kind>, with the versions added. */
export function cacheKey(url: URL, kind: string, parts: (string | number)[]): Request {
  const k = new URL(url.origin);
  k.pathname = `/__edge/${kind}${url.pathname}`;
  const q = new URLSearchParams(url.search);
  q.set("__v", parts.map((p) => String(p).replace(/[^A-Za-z0-9]/g, "")).join("."));
  k.search = q.toString();
  return new Request(k.toString());
}

export async function fromCache(key: Request): Promise<Response | null> {
  const c = edge();
  if (!c) return null;
  return (await c.match(key)) ?? null;
}

/** Stores a copy (the caller keeps the original to send). */
export function toCache(ctx: ExecutionContext | undefined, key: Request, res: Response): void {
  const c = edge();
  if (!c) return;
  const copy = new Response(res.clone().body, res);
  copy.headers.set("cache-control", `public, max-age=${EDGE_TTL}`);
  copy.headers.delete("set-cookie");
  const p = c.put(key, copy).catch((e) => console.error("edge cache put failed", e));
  if (ctx) ctx.waitUntil(p);
}

export function execCtx(c: Context<AppEnv>): ExecutionContext | undefined {
  try {
    return c.executionCtx as ExecutionContext;
  } catch {
    return undefined;
  }
}

/** Copy of a response with the headers the browser should get. */
export function forBrowser(res: Response, state: "HIT" | "MISS", cacheControl = "no-cache"): Response {
  const out = new Response(res.body, res);
  out.headers.set("cache-control", cacheControl);
  out.headers.set("x-edge-cache", state);
  return out;
}

const CACHEABLE = new Set([200, 404, 410]);

/** Middleware for the public API. Hits skip the handler (and its rate limit). */
export function apiCache(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (c.req.method !== "GET" || !edge()) return next();
    const url = new URL(c.req.url);
    const v = await getVersions(c.env.DB);
    const key = cacheKey(url, "api", [v.settings, v.data]);
    const hit = await fromCache(key);
    if (hit) return forBrowser(hit, "HIT");
    await next();
    if (CACHEABLE.has(c.res.status)) toCache(execCtx(c), key, c.res);
    c.res = forBrowser(c.res, "MISS");
  };
}
