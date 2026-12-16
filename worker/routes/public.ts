// Public read-only API: lists, search, detail, dealers, pages. Every value from
// the request is validated with Zod and bound as a parameter.
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { LISTING_TYPES, DEALER_TYPES, type ListingType } from "../../src/shared/constants";
import type {
  CardsByStock, ContentPage, DealerGone, DealerPageData, FeatureGroup, HeroSlides, ListingDetail,
  ListingGone,
} from "../../src/shared/types";
import { filtersSchema } from "../../src/shared/search-schema";
import { CARD_COLUMNS, CARD_JOINS, LIVE, dealerContacts, parseContacts, toCard, type CardRow } from "../lib/cards";
import { facets, search } from "../lib/search";
import { rateLimit } from "../lib/rate-limit";
import { apiCache } from "../lib/edge-cache";
import { botswanaDay } from "../../src/shared/format";

export const publicApi = new Hono<AppEnv>();

// Edge-cached by URL and the settings/data versions (lib/edge-cache.ts).
publicApi.use("*", apiCache());

function parseType(v: string | undefined): ListingType {
  return (LISTING_TYPES as readonly string[]).includes(v ?? "") ? (v as ListingType) : "vehicle_sale";
}

const typeParam = z.enum(LISTING_TYPES);
const notFound = { error: "not_found" } as const;

publicApi.get("/latest", async (c) => {
  const type = parseType(c.req.query("type"));
  const limit = Math.min(Number(c.req.query("limit")) || 12, 24);

  // Uses idx_listings_status_type_listed. The expires_at check hides adverts
  // the moment they expire, even before the daily cron runs.
  const { results } = await c.env.DB.prepare(
    `SELECT ${CARD_COLUMNS} FROM listings l ${CARD_JOINS}
      WHERE l.status = 'active' AND l.type = ? AND l.expires_at > ? AND d.is_active = 1
      ORDER BY l.last_listed_at DESC LIMIT ?`,
  )
    .bind(type, Date.now(), limit)
    .all<CardRow>();

  return c.json({ items: results.map(toCard) });
});

/** Active advert counts per section, for the home page quick links. */
publicApi.get("/counts", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT l.type, count(*) AS n FROM listings l JOIN dealers d ON d.id = l.dealer_id
      WHERE l.status = 'active' AND l.expires_at > ? AND d.is_active = 1 GROUP BY l.type`,
  )
    .bind(Date.now())
    .all<{ type: ListingType; n: number }>();
  const counts = Object.fromEntries(LISTING_TYPES.map((t) => [t, 0]));
  for (const r of results) counts[r.type] = r.n;
  return c.json(counts);
});

const dealerTypeQuery = z.enum(DEALER_TYPES).optional();

publicApi.get("/dealers", async (c) => {
  const type = dealerTypeQuery.safeParse(c.req.query("type") || undefined);
  if (!type.success) return c.json({ error: "invalid", message: "Unknown dealer type." }, 400);
  const { results } = await c.env.DB.prepare(
    `SELECT d.slug, d.name, d.type, d.location, d.logo_key,
            (SELECT count(*) FROM listings l WHERE l.dealer_id = d.id AND l.status = 'active' AND l.expires_at > ?) AS active_count
       FROM dealers d WHERE d.is_active = 1 AND (? IS NULL OR d.type = ?) ORDER BY d.name`,
  )
    .bind(Date.now(), type.data ?? null, type.data ?? null)
    .all();
  return c.json({ items: results });
});

publicApi.get("/listings/:stock", async (c) => {
  const stock = c.req.param("stock").toUpperCase();
  const db = c.env.DB;
  const t = Date.now();

  const row = await db
    .prepare(
      `SELECT ${CARD_COLUMNS}, l.id, l.dealer_id, l.status, l.expires_at, l.engine_cc, l.drive, l.driving_side, l.colour, l.condition,
              l.previous_owners, l.service_history, l.extra_notes, l.description,
              b.name AS brand, m.name AS model, bt.name AS body_type,
              d.type AS dealer_type, d.location AS dealer_location, d.is_active AS dealer_active,
              d.phone_1, d.phone_1_call, d.phone_1_whatsapp, d.phone_2, d.phone_2_call, d.phone_2_whatsapp
         FROM listings l ${CARD_JOINS}
         LEFT JOIN brands b ON b.id = l.brand_id
         LEFT JOIN models m ON m.id = l.model_id
         LEFT JOIN body_types bt ON bt.id = l.body_type_id
        WHERE l.stock_number = ?`,
    )
    .bind(stock)
    .first<Record<string, unknown> & CardRow>();

  if (!row || row.status === "deleted") return c.json({ error: "not_found" }, 404);

  const live = row.status === "active" && (row.expires_at as number) > t && row.dealer_active === 1;
  if (!live) {
    // 410 Gone (brief 5): the advert has ended. Offer live ones like it.
    const { results: similar } = await db
      .prepare(
        `SELECT ${CARD_COLUMNS} FROM listings l ${CARD_JOINS} LEFT JOIN brands b ON b.id = l.brand_id
          WHERE l.status = 'active' AND l.expires_at > ? AND d.is_active = 1 AND l.type = ? AND l.id <> ?
          ORDER BY (b.name IS ?) DESC, (l.dealer_id = ?) DESC, l.last_listed_at DESC LIMIT 4`,
      )
      .bind(t, row.type, row.id, (row.brand as string | null) ?? null, row.dealer_id)
      .all<CardRow>();
    const gone: ListingGone = {
      status: "expired",
      stock_number: row.stock_number,
      title: row.title,
      type: row.type,
      dealer: { name: row.dealer_name, slug: row.dealer_slug },
      similar: similar.map(toCard),
    };
    return c.json(gone, 410);
  }

  const [photos, features] = await db.batch([
    db.prepare("SELECT key_full, key_thumb, key_medium, width, height FROM listing_photos WHERE listing_id = ? ORDER BY sort_order").bind(row.id),
    db
      .prepare(
        `SELECT g.name AS grp, f.name FROM listing_features lf
           JOIN features f ON f.id = lf.feature_id JOIN feature_groups g ON g.id = f.group_id
          WHERE lf.listing_id = ? ORDER BY g.sort_order, f.sort_order`,
      )
      .bind(row.id),
  ]);

  const groups: FeatureGroup[] = [];
  for (const f of features.results as { grp: string; name: string }[]) {
    const last = groups.at(-1);
    if (last?.group === f.grp) last.features.push(f.name);
    else groups.push({ group: f.grp, features: [f.name] });
  }

  const contacts =
    parseContacts(row.contact_override as string | null) ?? dealerContacts(row as unknown as Parameters<typeof dealerContacts>[0]);

  const detail: ListingDetail = {
    ...toCard(row),
    whatsapp: contacts.find((n) => n.whatsapp)?.phone ?? null,
    brand: row.brand as string | null,
    model: row.model as string | null,
    body_type: row.body_type as string | null,
    engine_cc: row.engine_cc as number | null,
    drive: row.drive as string | null,
    driving_side: row.driving_side as string | null,
    colour: row.colour as string | null,
    condition: row.condition as string | null,
    previous_owners: row.previous_owners as number | null,
    service_history: row.service_history as string | null,
    extra_notes: row.extra_notes as string | null,
    description: row.description as string | null,
    photos: (photos.results as { key_full: string; key_thumb: string; key_medium: string | null; width: number; height: number }[]).map((p) => ({
      full: p.key_full,
      thumb: p.key_thumb,
      medium: p.key_medium,
      width: p.width,
      height: p.height,
    })),
    features: groups,
    contacts,
    dealer: {
      name: row.dealer_name,
      slug: row.dealer_slug,
      type: row.dealer_type as ListingDetail["dealer"]["type"],
      location: row.dealer_location as string | null,
    },
  };
  return c.json(detail);
});

// ---------------------------------------------------------------------------
// Search and filters (brief 6.1). Rate-limited per visitor.

const searchLimit = rateLimit("SEARCH_LIMITER", "Too many searches. Wait a minute and try again.");

publicApi.get("/search/:type", searchLimit, async (c) => {
  const type = typeParam.safeParse(c.req.param("type"));
  if (!type.success) return c.json(notFound, 404);
  const query = Object.fromEntries(Object.entries(c.req.query()).filter(([, v]) => v !== ""));
  const parsed = filtersSchema.safeParse(query);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return c.json({ error: "invalid", message: `Check the ${issue?.path.join(".") || "filters"}.` }, 400);
  }
  return c.json(await search(c.env.DB, type.data, parsed.data, Date.now()));
});

publicApi.get("/facets/:type", async (c) => {
  const type = typeParam.safeParse(c.req.param("type"));
  if (!type.success) return c.json(notFound, 404);
  return c.json(await facets(c.env.DB, type.data, Date.now()));
});

// ---------------------------------------------------------------------------
// Home page hero: paid featured adverts; the latest cars with photos if none.

const MAX_SLIDES = 6;

publicApi.get("/featured", async (c) => {
  const db = c.env.DB;
  const t = Date.now();
  const cols = `${CARD_COLUMNS}, p.key_full AS photo_full, p.key_medium AS photo_medium`;
  let featured = true;
  let { results } = await db
    .prepare(
      `SELECT ${cols} FROM listings l ${CARD_JOINS}
        WHERE ${LIVE} AND l.featured_until > ? ORDER BY l.featured_at, l.id LIMIT ?`,
    )
    .bind(t, t, MAX_SLIDES)
    .all<CardRow & { photo_full: string | null; photo_medium: string | null }>();
  if (results.length === 0) {
    featured = false;
    ({ results } = await db
      .prepare(
        `SELECT ${cols} FROM listings l ${CARD_JOINS}
          WHERE ${LIVE} AND l.type = 'vehicle_sale' AND p.id IS NOT NULL ORDER BY l.last_listed_at DESC LIMIT 4`,
      )
      .bind(t)
      .all<CardRow & { photo_full: string | null; photo_medium: string | null }>());
  }
  const body: HeroSlides = {
    featured,
    items: results.map((r) => ({
      ...toCard(r),
      photo: r.photo_full && r.thumb
        ? { full: r.photo_full, thumb: r.thumb, medium: r.photo_medium, width: r.thumb_w ?? 1600, height: r.thumb_h ?? 1200 }
        : null,
    })),
  };
  return c.json(body);
});

// ---------------------------------------------------------------------------
// Saved and recently viewed adverts: cards for a list of stock numbers.

const stocksQuery = z
  .string()
  .regex(/^CF-\d{5,6}(,CF-\d{5,6}){0,59}$/i)
  .transform((s) => [...new Set(s.toUpperCase().split(","))]);

publicApi.get("/cards", searchLimit, async (c) => {
  const parsed = stocksQuery.safeParse(c.req.query("stocks") ?? "");
  if (!parsed.success) return c.json({ error: "invalid", message: "Send up to 60 stock numbers." }, 400);
  const stocks = parsed.data;
  const { results } = await c.env.DB.prepare(
    `SELECT ${CARD_COLUMNS} FROM listings l ${CARD_JOINS}
      WHERE ${LIVE} AND l.stock_number IN (${stocks.map(() => "?").join(", ")})`,
  )
    .bind(Date.now(), ...stocks)
    .all<CardRow>();
  const items = results.map(toCard);
  const live = new Set(items.map((i) => i.stock_number));
  const body: CardsByStock = { items, gone: stocks.filter((s) => !live.has(s)) };
  return c.json(body);
});

// ---------------------------------------------------------------------------
// Dealer page: details, numbers and every live advert.

const slugParam = z.string().regex(/^[a-z0-9-]{1,80}$/);

publicApi.get("/dealers/:slug", async (c) => {
  const slug = slugParam.safeParse(c.req.param("slug"));
  if (!slug.success) return c.json(notFound, 404);
  const db = c.env.DB;
  const t = Date.now();
  const d = await db
    .prepare(
      `SELECT id, slug, name, type, location, address, about, logo_key, is_active,
              phone_1, phone_1_call, phone_1_whatsapp, phone_2, phone_2_call, phone_2_whatsapp
         FROM dealers WHERE slug = ?`,
    )
    .bind(slug.data)
    .first<Record<string, unknown> & Parameters<typeof dealerContacts>[0]>();
  if (!d) return c.json(notFound, 404);
  if (d.is_active !== 1) {
    const gone: DealerGone = { status: "inactive", name: d.name as string };
    return c.json(gone, 410);
  }
  const { results } = await db
    .prepare(
      `SELECT ${CARD_COLUMNS} FROM listings l ${CARD_JOINS}
        WHERE ${LIVE} AND l.dealer_id = ? ORDER BY l.last_listed_at DESC LIMIT 200`,
    )
    .bind(t, d.id)
    .all<CardRow>();
  const body: DealerPageData = {
    dealer: {
      slug: d.slug as string,
      name: d.name as string,
      type: d.type as DealerPageData["dealer"]["type"],
      location: (d.location as string | null) ?? null,
      address: (d.address as string | null) ?? null,
      about: (d.about as string | null) ?? null,
      logo_key: (d.logo_key as string | null) ?? null,
      active_count: results.length,
      contacts: dealerContacts(d),
    },
    items: results.map(toCard),
  };
  return c.json(body);
});

// ---------------------------------------------------------------------------
// Content pages. The Owner's contact details reach the page inlined in the HTML (lib/html-inject.ts).

publicApi.get("/pages/:slug", async (c) => {
  const slug = slugParam.safeParse(c.req.param("slug"));
  if (!slug.success) return c.json(notFound, 404);
  const page = await c.env.DB.prepare("SELECT slug, title, body, updated_at, meta_title, meta_description FROM pages WHERE slug = ? AND is_published = 1")
    .bind(slug.data)
    .first<ContentPage>();
  return page ? c.json(page) : c.json(notFound, 404);
});


const monthKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Gaborone", year: "numeric", month: "2-digit" });

/**
 * Counts a view of a live advert (reports, brief 8.6). The advert page calls
 * this once per visit. Same-site only and rate-limited, like search.
 */
publicApi.post("/views/:stock", rateLimit("SEARCH_LIMITER"), async (c) => {
  if (c.req.header("origin") !== new URL(c.req.url).origin) return c.body(null, 403);
  const stock = /^CF-\d{5,}$/.exec(c.req.param("stock"))?.[0];
  if (!stock) return c.body(null, 400);
  const month = monthKey.format(Date.now()).slice(0, 7);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE listings SET views = views + 1 WHERE stock_number = ? AND status = 'active'").bind(stock),
    c.env.DB.prepare(
      `INSERT INTO listing_views (listing_id, month, views)
         SELECT id, ?, 1 FROM listings WHERE stock_number = ? AND status = 'active'
       ON CONFLICT (listing_id, month) DO UPDATE SET views = views + 1`,
    ).bind(month, stock),
  ]);
  return c.body(null, 204);
});

/**
 * Counts a visitor for the dashboard (one per browser per Botswana day; the
 * site layout calls it once a day). Only a daily total is stored, nothing
 * about the visitor. Same-site only and rate-limited, like search.
 */
publicApi.post("/visit", rateLimit("SEARCH_LIMITER"), async (c) => {
  if (c.req.header("origin") !== new URL(c.req.url).origin) return c.body(null, 403);
  const day = botswanaDay(Date.now());
  await c.env.DB.prepare("INSERT INTO site_visits (day, visitors) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET visitors = visitors + 1")
    .bind(day)
    .run();
  return c.body(null, 204);
});
