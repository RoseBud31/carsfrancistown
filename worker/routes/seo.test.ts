// Phase 7: what each public page's HTML carries (status, title, canonical,
// JSON-LD, crawlable copy, inlined data), redirects, the sitemap and robots,
// and the edge cache. Runs the real public API against SQLite.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { publicApi } from "./public";
import { seoFiles, urlset } from "./seo-files";
import { fakeD1 } from "../test/fake-env";
import { loadSettings } from "../lib/site-settings";
import { buildPage, type ApiFetch, type PageModel } from "../lib/seo-page";
import { pageHead } from "../lib/html-inject";
import { DAY_MS } from "../../src/shared/constants";
import { HOME_API, listingApi, searchApi } from "../../src/shared/page-data";

const SITE = "https://carsfrancistown.com";
const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;
let env: { DB: ReturnType<typeof fakeD1>; ENVIRONMENT: string; SITE_URL: string; SEARCH_INDEXING: string };
let n = 0;

function add(v: Partial<Record<string, unknown>> & { title: string }) {
  const s = `CF-${String(++n).padStart(5, "0")}`;
  const t = Date.now();
  const row: Record<string, unknown> = { type: "vehicle_sale", dealer_id: 1, price: 100000, status: "active", expires_at: t + 10 * DAY_MS, ...v };
  env.DB.sqlite
    .prepare(
      `INSERT INTO listings (stock_number, type, dealer_id, title, price, price_per_day, year, mileage_km, status, published_at, last_listed_at, expires_at, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 2019, 98000, ?, ?, ?, ?, ?, 0, ?)`,
    )
    .run(...([s, row.type, row.dealer_id, row.title, row.price ?? null, row.price_per_day ?? null, row.status, t - n * 1000, t - n * 1000, row.expires_at, row.description ?? null, t] as never[]));
  return s;
}

const api: ApiFetch = async (path) => {
  const r = await publicApi.request(`http://localhost${path.replace("/api/public", "")}`, {}, env, ctx);
  return { code: r.status, body: await r.json() };
};
async function page(path: string): Promise<PageModel> {
  const { settings } = await loadSettings(env.DB);
  return buildPage(new URL(`http://localhost${path}`), settings, SITE, api);
}
const ld = (p: PageModel, type: string) => p.jsonLd.find((x) => (x as { "@type": string })["@type"] === type) as Record<string, any> | undefined;

beforeEach(() => {
  env = { DB: fakeD1(), ENVIRONMENT: "production", SITE_URL: SITE, SEARCH_INDEXING: "on" };
  n = 0;
  env.DB.sqlite.exec(`
    INSERT INTO dealers (id, slug, name, type, phone_1, location, about, created_at, updated_at) VALUES
      (1, 'kgosi', 'Kgosi Motors', 'car_dealer', '+26771234567', 'Blue Jacket Street', 'Family cars.', 0, 0),
      (2, 'gone', 'Gone Motors', 'car_dealer', '+26771234568', NULL, NULL, 0, 0);
    UPDATE dealers SET is_active = 0 WHERE id = 2;
  `);
});

describe("advert pages", () => {
  it("carries the title, description, Car JSON-LD, preload and the advert's data", async () => {
    const stock = add({ title: "Toyota Hilux 2019", price: 385000, description: "One owner." });
    env.DB.sqlite.prepare("INSERT INTO listing_photos (listing_id, key_full, key_thumb, width, height, sort_order) VALUES (1, 'listings/1/a-full.webp', 'listings/1/a-thumb.webp', 1600, 1200, 0)").run();
    const p = await page(`/vehicles/${stock}`);
    expect(p.status).toBe(200);
    expect(p.title).toBe("Toyota Hilux 2019 for sale in Francistown | Cars Francistown");
    expect(p.description).toContain("P 385,000");
    expect(p.description).toContain("Kgosi Motors in Francistown, Botswana");
    expect(p.canonical).toBe(`${SITE}/vehicles/${stock}`);
    expect(p.image).toEqual({ url: `${SITE}/img/listings/1/a-full.webp`, width: 1600, height: 1200 });
    expect(p.preload[0].srcset).toBe("/img/listings/1/a-thumb.webp 480w, /img/listings/1/a-full.webp 1600w");
    const car = ld(p, "Car")!;
    expect(car.offers).toMatchObject({ price: 385000, priceCurrency: "BWP", seller: { "@type": "AutoDealer", name: "Kgosi Motors" } });
    expect(car.mileageFromOdometer).toEqual({ "@type": "QuantitativeValue", value: 98000, unitCode: "KMT" });
    expect(ld(p, "BreadcrumbList")!.itemListElement).toHaveLength(3);
    expect(Object.keys(p.data)).toEqual([listingApi(stock)]);
    expect(p.body).toContain("<h1>Toyota Hilux 2019</h1>");
    expect(p.body).toContain('href="/dealers/kgosi"');
  });

  it("redirects to the one canonical URL", async () => {
    const stock = add({ title: "Rental Polo", type: "rental", price: null, price_per_day: 450 });
    for (const path of [`/rentals/${stock.toLowerCase()}`, `/rentals/${stock}-vw-polo`, `/vehicles/${stock}`, "/rentals/"]) {
      const p = await page(path);
      expect(p.status, path).toBe(301);
      expect(p.redirect, path).toBe(path === "/rentals/" ? "/rentals" : `/rentals/${stock}`);
    }
  });

  it("gives 410 for an ended advert, with similar adverts, and 404 for a missing one", async () => {
    add({ title: "Live Navara" });
    const ended = add({ title: "Ended Hilux", status: "expired" });
    const gone = await page(`/vehicles/${ended}`);
    expect(gone.status).toBe(410);
    expect(gone.noindex).toBe(true);
    expect(gone.canonical).toBeNull();
    expect(gone.data[listingApi(ended)].code).toBe(410);
    expect(gone.body).toContain("Live Navara");

    for (const path of ["/vehicles/CF-99999", "/vehicles/not-a-stock-number", "/nowhere", "/vehicles/CF-00001/extra"]) {
      const p = await page(path);
      expect(p.status, path).toBe(404);
      expect(p.noindex).toBe(true);
    }
  });

  it("escapes advert text in the crawlable copy and the JSON-LD", async () => {
    const stock = add({ title: 'Hilux </script><img src=x onerror="alert(1)">', description: "Line one\n<b>two</b>" });
    const p = await page(`/vehicles/${stock}`);
    expect(p.body).not.toContain("<img src=x");
    expect(p.body).toContain("&lt;/script&gt;&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(p.body).toContain("Line one<br>&lt;b&gt;two&lt;/b&gt;");
    const head = pageHead(p, "Cars Francistown", `${SITE}/vehicles/${stock}`);
    expect(head).not.toContain("</script><img");
    expect(head).toContain("\\u003c/script\\u003e");
    expect(head).toContain('content="Hilux &lt;/script&gt;');
  });
});

describe("other pages", () => {
  it("home: Organization and WebSite JSON-LD, every section's data, the first slide preloaded", async () => {
    add({ title: "Toyota Hilux 2019" });
    const p = await page("/");
    expect(p.title).toBe("Cars, rentals and motoring services in Francistown, Botswana | Cars Francistown");
    expect(ld(p, "WebSite")!.potentialAction.target.urlTemplate).toBe(`${SITE}/vehicles?q={search_term_string}`);
    expect(ld(p, "Organization")!.url).toBe(`${SITE}/`);
    expect(Object.keys(p.data).sort()).toEqual(Object.values(HOME_API).sort());
    expect(p.body).toContain("Find your next car in Francistown");
    expect(p.body).toContain(`href="/vehicles/CF-00001"`);
  });

  it("lists: canonical drops filters but keeps the page; inlines the same search URLs the app asks for", async () => {
    for (let i = 0; i < 30; i++) add({ title: `Car ${i}` });
    const plain = await page("/vehicles");
    expect(plain.canonical).toBe(`${SITE}/vehicles`);
    expect(plain.body).toContain('href="/vehicles?page=2" rel="next"');
    expect(plain.preload).toHaveLength(0); // no photos in this data
    const p2 = await page("/vehicles?page=2");
    expect(p2.canonical).toBe(`${SITE}/vehicles?page=2`);
    expect(Object.keys(p2.data)).toContain(searchApi("vehicle_sale", { page: 2 }, 1));
    expect(Object.keys(p2.data)).toContain(searchApi("vehicle_sale", { page: 2 }, 2));
    const filtered = await page("/vehicles?q=car&sort=price_asc");
    expect(filtered.canonical).toBe(`${SITE}/vehicles`);
  });

  it("dealers: business JSON-LD, 410 when deactivated, lowercase slugs", async () => {
    const d = await page("/dealers/kgosi");
    expect(d.title).toBe("Kgosi Motors in Francistown | Cars Francistown");
    expect(d.description).toBe("Family cars.");
    expect(ld(d, "AutoDealer")).toMatchObject({ name: "Kgosi Motors", telephone: "+26771234567", address: { addressLocality: "Francistown", addressCountry: "BW" } });
    expect((await page("/dealers/gone")).status).toBe(410);
    expect((await page("/dealers/Kgosi")).redirect).toBe("/dealers/kgosi");
    expect((await page("/dealers/nobody")).status).toBe(404);
  });

  it("content pages use the Owner's search title and description", async () => {
    env.DB.sqlite.exec("DELETE FROM pages");
    env.DB.sqlite
      .prepare("INSERT INTO pages (slug, title, body, meta_title, meta_description, is_published, updated_at) VALUES ('about', 'About', '# Hi\n\nWe are [local](/p/x).', 'About Cars Francistown', NULL, 1, 0)")
      .run();
    const p = await page("/p/about");
    expect(p.title).toBe("About Cars Francistown | Cars Francistown");
    expect(p.description).toBe("Hi We are local.");
    expect((await page("/p/missing")).status).toBe(404);
  });

  it("the saved list is not indexed", async () => {
    const p = await page("/saved");
    expect(p.noindex).toBe(true);
    expect(p.canonical).toBeNull();
  });
});

describe("sitemap and robots", () => {
  it("lists live adverts, active dealers, sections and pages; skips ended ones", async () => {
    const live = add({ title: "Live" });
    const ended = add({ title: "Ended", status: "expired" });
    add({ title: "From gone dealer", dealer_id: 2 });
    const r = await seoFiles.request("http://localhost/sitemap.xml", {}, env, ctx);
    expect(r.headers.get("content-type")).toContain("application/xml");
    const xml = await r.text();
    expect(xml).toContain(`<loc>${SITE}/vehicles/${live}</loc>`);
    expect(xml).not.toContain(ended);
    expect(xml).not.toContain("CF-00003");
    expect(xml).toContain(`<loc>${SITE}/dealers/kgosi</loc>`);
    expect(xml).not.toContain("/dealers/gone");
    expect(xml).toContain(`<loc>${SITE}/rentals</loc>`);
    expect(xml).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    expect((await seoFiles.request("http://localhost/sitemap-2.xml", {}, env, ctx)).status).toBe(404);
  });

  it("escapes URLs", () => {
    expect(urlset([{ loc: "https://x.com/a?b=1&c=2" }])).toContain("<loc>https://x.com/a?b=1&amp;c=2</loc>");
  });

  it("robots.txt keeps crawlers out of the dashboard and API and points at the sitemap", async () => {
    const txt = await (await seoFiles.request(`${SITE}/robots.txt`, {}, env, ctx)).text();
    expect(txt).toContain("Disallow: /admin");
    expect(txt).toContain("Disallow: /api/");
    expect(txt).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  });

  it("with indexing on, the preview address still keeps crawlers out", async () => {
    const txt = await (await seoFiles.request("https://carsfrancistown.carsfrancistown.workers.dev/robots.txt", {}, env, ctx)).text();
    expect(txt).toBe("User-agent: *\nDisallow: /\n");
  });

  it("a preview (indexing off) keeps every crawler out", async () => {
    env.SEARCH_INDEXING = "off";
    const txt = await (await seoFiles.request(`${SITE}/robots.txt`, {}, env, ctx)).text();
    expect(txt).toBe("User-agent: *\nDisallow: /\n");
  });
});

describe("edge cache", () => {
  const store = new Map<string, Response>();
  beforeEach(() => {
    store.clear();
    (globalThis as { caches?: unknown }).caches = {
      default: {
        match: async (k: Request) => store.get(k.url)?.clone(),
        put: async (k: Request, r: Response) => void store.set(k.url, r.clone()),
      },
    };
  });
  afterEach(() => {
    delete (globalThis as { caches?: unknown }).caches;
  });
  const get = () => publicApi.request("http://localhost/counts", {}, env, ctx);

  it("serves repeat requests from the cache until a version changes", async () => {
    add({ title: "One" });
    const first = await get();
    expect(first.headers.get("x-edge-cache")).toBe("MISS");
    expect(((await first.json()) as Record<string, number>).vehicle_sale).toBe(1);
    await new Promise((r) => setTimeout(r, 0)); // let the cache write finish
    const second = await get();
    expect(second.headers.get("x-edge-cache")).toBe("HIT");

    add({ title: "Two" });
    env.DB.sqlite.exec("UPDATE app_meta SET value = value + 1 WHERE key = 'data_version'");
    const third = await get();
    expect(third.headers.get("x-edge-cache")).toBe("MISS");
    expect(((await third.json()) as Record<string, number>).vehicle_sale).toBe(2);
    expect([...store.keys()].every((k) => k.includes("/__edge/api/counts?__v="))).toBe(true);
  });

  it("does not keep errors", async () => {
    const r = await publicApi.request("http://localhost/dealers?type=nonsense", {}, env, ctx);
    expect(r.status).toBe(400);
    expect(store.size).toBe(0);
  });
});
