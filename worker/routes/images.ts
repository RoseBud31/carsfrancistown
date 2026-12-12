// Serves images from R2 at /img/<key>.
// Decision: images go through the Worker (not a public R2 bucket) so there's one
// origin, one CSP entry and no extra DNS. Keys are unique (uuid), so responses
// are immutable and cached for a year at the edge and in the browser.
import { Hono } from "hono";
import type { AppEnv } from "../types";

const ALLOWED_PREFIXES = ["listings/", "dealers/", "site/"];

export const images = new Hono<AppEnv>();

images.get("/*", async (c) => {
  const key = decodeURIComponent(new URL(c.req.url).pathname.replace(/^\/img\//, ""));
  if (!ALLOWED_PREFIXES.some((p) => key.startsWith(p)) || key.includes("..")) return c.notFound();

  const cache = caches.default;
  const cached = await cache.match(c.req.raw);
  if (cached) return cached;

  const obj = await c.env.BUCKET.get(key);
  if (!obj) return c.notFound();

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("cache-control", "public, max-age=31536000, immutable");
  headers.set("x-content-type-options", "nosniff");
  if (key.endsWith(".svg")) {
    // An uploaded SVG logo can never run script, even if opened directly.
    headers.set("content-type", "image/svg+xml");
    headers.set("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
  }
  const res = new Response(obj.body, { headers });
  c.executionCtx.waitUntil(cache.put(c.req.raw, res.clone()));
  return res;
});
