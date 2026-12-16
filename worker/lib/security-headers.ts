// Security headers on every Worker response (brief 13). Built files under
// /assets, /fonts and /brand are served without the Worker; public/_headers
// covers those.
//
// CSP: scripts only from this site (plus Cloudflare Web Analytics when the
// Owner turns it on). There are no inline scripts: the settings, page data and
// JSON-LD blocks are JSON, which browsers don't run. Inline styles stay allowed
// for the Owner's theme <style> block and React style attributes. The AI
// provider is only ever called by the Worker, so it isn't listed.
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://cloudflareinsights.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

export const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": CSP,
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
};

/** Search engines may index the site only when SEARCH_INDEXING is "on" (the live domain, not a preview). */
export function indexingAllowed(env: Pick<Env, "SEARCH_INDEXING">): boolean {
  return env.SEARCH_INDEXING === "on";
}

export function securityHeaders(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await next();
    // Responses from fetch() or the cache can have read-only headers.
    const res = new Response(c.res.body, c.res);
    const dev = c.env.ENVIRONMENT === "development";
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      // The Vite dev server injects an inline script and uses a websocket for
      // hot reload, which this CSP would block (a blank page). Only in local dev.
      if (dev && k === "content-security-policy") continue;
      res.headers.set(k, v);
    }
    const https = new URL(c.req.url).protocol === "https:";
    if (https && !dev) res.headers.set("strict-transport-security", "max-age=31536000");
    if (!indexingAllowed(c.env)) res.headers.set("x-robots-tag", "noindex, nofollow");
    c.res = res;
  };
}
