// Security headers (brief 13) on every Worker response, including streamed
// and read-only ones, and the preview's noindex.
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import type { AppEnv } from "../types";
import { securityHeaders, wwwRedirect } from "./security-headers";

function app() {
  const a = new Hono<AppEnv>();
  a.use("*", securityHeaders());
  a.use("*", wwwRedirect());
  a.get("/page", (c) => c.html("<p>hi</p>"));
  // Like ASSETS.fetch(): a response whose headers can't be changed.
  a.get("/asset", () => {
    const r = Response.redirect("https://x.test/elsewhere", 302);
    return r;
  });
  return a;
}

describe("security headers", () => {
  it("sends CSP and the other headers, with HSTS on https only", async () => {
    const r = await app().request("https://site.test/page", {}, { ENVIRONMENT: "production", SEARCH_INDEXING: "on" });
    const csp = r.headers.get("content-security-policy")!;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' https://static.cloudflareinsights.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(r.headers.get("permissions-policy")).toContain("camera=()");
    expect(r.headers.get("strict-transport-security")).toBe("max-age=31536000");
    expect(r.headers.get("x-robots-tag")).toBeNull();
    const local = await app().request("http://localhost/page", {}, { ENVIRONMENT: "development", SEARCH_INDEXING: "on" });
    expect(local.headers.get("strict-transport-security")).toBeNull();
    // Vite's dev server needs inline scripts and a websocket: no CSP in local development.
    expect(local.headers.get("content-security-policy")).toBeNull();
    expect(local.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("works on read-only responses", async () => {
    const r = await app().request("https://site.test/asset", {}, { ENVIRONMENT: "production", SEARCH_INDEXING: "on" });
    expect(r.status).toBe(302);
    expect(r.headers.get("x-frame-options")).toBe("DENY");
  });

  it("only the SITE_URL address may be indexed, so the preview never competes with it", async () => {
    const env = { ENVIRONMENT: "production", SEARCH_INDEXING: "on", SITE_URL: "https://carsfrancistown.com" };
    expect((await app().request("https://carsfrancistown.com/page", {}, env)).headers.get("x-robots-tag")).toBeNull();
    const preview = await app().request("https://carsfrancistown.carsfrancistown.workers.dev/page", {}, env);
    expect(preview.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("sends www to the address without www, keeping the path", async () => {
    const r = await app().request("https://www.carsfrancistown.com/parts?cat=engines", {}, { ENVIRONMENT: "production" });
    expect(r.status).toBe(301);
    expect(r.headers.get("location")).toBe("https://carsfrancistown.com/parts?cat=engines");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("sends http to https in production, but not in local development", async () => {
    const r = await app().request("http://www.carsfrancistown.com/vehicles", {}, { ENVIRONMENT: "production" });
    expect(r.status).toBe(301);
    expect(r.headers.get("location")).toBe("https://carsfrancistown.com/vehicles");
    const local = await app().request("http://localhost/page", {}, { ENVIRONMENT: "development" });
    expect(local.status).toBe(200);
  });

  it("a preview tells search engines not to index anything", async () => {
    const r = await app().request("https://preview.workers.dev/page", {}, { ENVIRONMENT: "production", SEARCH_INDEXING: "off" });
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});
