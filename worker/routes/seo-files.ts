// /robots.txt and /sitemap.xml (brief 10.4, 10.5). The sitemap lists live
// adverts, active dealers, the sections and published content pages, with
// lastmod. Over 5,000 URLs it becomes an index of /sitemap-1.xml, -2, ...
// Edge-cached by the settings and data versions.
import { Hono, type Context } from "hono";
import type { AppEnv } from "../types";
import { LISTING_TYPE_PATH, LISTING_TYPES, type ListingType } from "../../src/shared/constants";
import { LIVE } from "../lib/cards";
import { cacheKey, execCtx, forBrowser, fromCache, getVersions, toCache } from "../lib/edge-cache";
import { indexingAllowed } from "../lib/security-headers";

export const seoFiles = new Hono<AppEnv>();

export const SITEMAP_LIMIT = 5000;

export function siteUrl(c: Context<AppEnv>): string {
  const origin = new URL(c.req.url).origin;
  return c.env.ENVIRONMENT === "development" || !c.env.SITE_URL ? origin : c.env.SITE_URL.replace(/\/+$/, "");
}

// A preview (SEARCH_INDEXING not "on") asks search engines to stay out entirely.
seoFiles.get("/robots.txt", (c) =>
  c.text(
    indexingAllowed(c.env, c.req.url)
      ? `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${siteUrl(c)}/sitemap.xml\n`
      : "User-agent: *\nDisallow: /\n",
    200,
    { "cache-control": "public, max-age=3600" },
  ),
);

type Entry = { loc: string; lastmod?: number };

export async function sitemapEntries(db: D1Database, base: string): Promise<Entry[]> {
  const t = Date.now();
  const [listings, dealers, pages, cats] = await db.batch([
    db
      .prepare(
        `SELECT l.stock_number, l.type, max(l.updated_at, l.published_at, coalesce(l.renewed_at, 0)) AS lastmod
           FROM listings l JOIN dealers d ON d.id = l.dealer_id WHERE ${LIVE} ORDER BY l.id`,
      )
      .bind(t),
    db.prepare("SELECT slug, updated_at FROM dealers WHERE is_active = 1 ORDER BY id"),
    db.prepare("SELECT slug, updated_at FROM pages WHERE is_published = 1 ORDER BY slug"),
    // Category pages (/services?cat=towing, /parts?cat=engines) that have live adverts.
    db
      .prepare(
        `SELECT l.type, sc.slug, max(max(l.updated_at, l.published_at, coalesce(l.renewed_at, 0))) AS lastmod
           FROM listings l JOIN dealers d ON d.id = l.dealer_id JOIN service_categories sc ON sc.id = l.service_category_id
          WHERE ${LIVE} AND l.type IN ('service', 'parts_offer') GROUP BY l.type, sc.id ORDER BY l.type, sc.sort_order`,
      )
      .bind(t),
  ]);
  const ads = listings.results as { stock_number: string; type: ListingType; lastmod: number }[];
  const newest = (type?: ListingType) =>
    ads.reduce<number | undefined>((m, a) => (!type || a.type === type ? Math.max(m ?? 0, a.lastmod) : m), undefined);
  const ds = dealers.results as { slug: string; updated_at: number }[];
  return [
    { loc: `${base}/`, lastmod: newest() },
    ...LISTING_TYPES.map((type) => ({ loc: `${base}/${LISTING_TYPE_PATH[type]}`, lastmod: newest(type) })),
    ...(cats.results as { type: ListingType; slug: string; lastmod: number }[]).map((c) => ({
      loc: `${base}/${LISTING_TYPE_PATH[c.type]}?cat=${encodeURIComponent(c.slug)}`,
      lastmod: c.lastmod,
    })),
    { loc: `${base}/dealers`, lastmod: ds.reduce<number | undefined>((m, d) => Math.max(m ?? 0, d.updated_at), undefined) },
    { loc: `${base}/contact` },
    ...ads.map((a) => ({ loc: `${base}/${LISTING_TYPE_PATH[a.type]}/${a.stock_number}`, lastmod: a.lastmod })),
    ...ds.map((d) => ({ loc: `${base}/dealers/${d.slug}`, lastmod: d.updated_at })),
    ...(pages.results as { slug: string; updated_at: number }[]).map((p) => ({ loc: `${base}/p/${p.slug}`, lastmod: p.updated_at })),
  ];
}

const xml = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[ch]!);
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function urlset(entries: Entry[]): string {
  const urls = entries
    .map((e) => `<url><loc>${xml(e.loc)}</loc>${e.lastmod ? `<lastmod>${day(e.lastmod)}</lastmod>` : ""}</url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function sitemapIndex(base: string, count: number): string {
  const maps = Array.from({ length: count }, (_, i) => `<sitemap><loc>${xml(`${base}/sitemap-${i + 1}.xml`)}</loc></sitemap>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${maps}\n</sitemapindex>\n`;
}

/** n = 0: /sitemap.xml (the list, or the index when it's too long); n >= 1: one part. */
async function sitemap(c: Context<AppEnv>, n: number) {
  const url = new URL(c.req.url);
  const v = await getVersions(c.env.DB);
  const key = cacheKey(url, "sitemap", [v.settings, v.data]);
  const hit = await fromCache(key);
  if (hit) return forBrowser(hit, "HIT", "public, max-age=600");

  const base = siteUrl(c);
  const entries = await sitemapEntries(c.env.DB, base);
  const parts = Math.max(1, Math.ceil(entries.length / SITEMAP_LIMIT));
  let body: string;
  if (n === 0) body = parts === 1 ? urlset(entries) : sitemapIndex(base, parts);
  else if (n <= parts) body = urlset(entries.slice((n - 1) * SITEMAP_LIMIT, n * SITEMAP_LIMIT));
  else return c.text("Not found", 404);

  const res = new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } });
  toCache(execCtx(c), key, res);
  return forBrowser(res, "MISS", "public, max-age=600");
}

seoFiles.get("/sitemap.xml", (c) => sitemap(c, 0));
seoFiles.get("/:file{sitemap-[0-9]{1,4}\\.xml}", (c) => sitemap(c, Number(c.req.param("file").replace(/\D/g, ""))));
