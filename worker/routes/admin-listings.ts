// Adverts (brief 3.2, 8.2): list, load, create, edit; the managed lists the
// form needs; adding brands and models from the form.
import { Hono, type Context } from "hono";
import type { AppEnv } from "../types";
import { requirePermission } from "../lib/auth";
import { auditStmt, bumpVersionStmt, nextStockNumber, now } from "../lib/db";
import { copyObject, deleteKeys, photoKeys } from "../lib/r2";
import { getSystemSettings } from "../lib/settings";
import { moveToBin, purgeNow, renewListings } from "../lib/lifecycle";
import { idParam, parseBody } from "../lib/validate";
import { DAY_MS, LISTING_TYPE_LABELS } from "../../src/shared/constants";
import { slugify } from "../../src/shared/format";
import {
  applyType, featureSchema, idsSchema, listingQuerySchema, listingInputSchema, nameSchema, vehicleTitle,
  type AdminListing, type AdminListingRow, type AdminPhoto, type ListingData, type Lookups,
} from "../../src/shared/schemas/listing";

export const listingsApi = new Hono<AppEnv>();

listingsApi.use("*", requirePermission("adverts.manage"));

const PAGE = 50;

class Refused extends Error {
  constructor(public field: string, message: string, public status: 400 | 404 | 409 = 400) {
    super(message);
  }
}
const refuse = (c: Context, e: Refused) => c.json({ error: "invalid", message: e.message, fields: { [e.field]: e.message } }, e.status);

const marks = (n: number) => Array.from({ length: n }, () => "?").join(",");

// ---------------------------------------------------------------------------
// Lookups and managed lists

async function canAddBrands(c: Context<AppEnv>): Promise<boolean> {
  if (c.get("user").role === "owner") return true;
  return (await getSystemSettings(c.env.DB)).staffCanAddBrands;
}

listingsApi.get("/lookups", async (c) => {
  const db = c.env.DB;
  const [brands, models, bodies, cats, partCats, groups, features] = await db.batch([
    db.prepare("SELECT id, name FROM brands WHERE is_hidden = 0 ORDER BY sort_order, name"),
    db.prepare("SELECT id, brand_id, name FROM models WHERE is_hidden = 0 ORDER BY name"),
    db.prepare("SELECT id, name FROM body_types WHERE is_hidden = 0 ORDER BY sort_order, name"),
    db.prepare("SELECT id, name FROM service_categories WHERE is_hidden = 0 AND kind = 'service' ORDER BY sort_order, name"),
    db.prepare("SELECT id, name FROM service_categories WHERE is_hidden = 0 AND kind = 'parts' ORDER BY sort_order, name"),
    db.prepare("SELECT id, name FROM feature_groups WHERE is_hidden = 0 ORDER BY sort_order, name"),
    db.prepare("SELECT id, group_id, name FROM features WHERE is_hidden = 0 ORDER BY sort_order, name"),
  ]);
  const settings = await getSystemSettings(db);
  const byBrand = new Map<number, { id: number; name: string }[]>();
  for (const m of models.results as { id: number; brand_id: number; name: string }[]) {
    const list = byBrand.get(m.brand_id) ?? [];
    list.push({ id: m.id, name: m.name });
    byBrand.set(m.brand_id, list);
  }
  const byGroup = new Map<number, { id: number; name: string }[]>();
  for (const f of features.results as { id: number; group_id: number; name: string }[]) {
    const list = byGroup.get(f.group_id) ?? [];
    list.push({ id: f.id, name: f.name });
    byGroup.set(f.group_id, list);
  }
  const out: Lookups = {
    brands: (brands.results as { id: number; name: string }[]).map((b) => ({ ...b, models: byBrand.get(b.id) ?? [] })),
    body_types: bodies.results as Lookups["body_types"],
    service_categories: cats.results as Lookups["service_categories"],
    part_categories: partCats.results as Lookups["part_categories"],
    feature_groups: (groups.results as { id: number; name: string }[])
      .map((g) => ({ ...g, features: byGroup.get(g.id) ?? [] }))
      .filter((g) => g.features.length),
    max_photos: settings.maxPhotos,
    can_add_brands: c.get("user").role === "owner" || settings.staffCanAddBrands,
  };
  return c.json(out);
});

listingsApi.post("/brands", async (c) => {
  if (!(await canAddBrands(c))) return c.json({ error: "forbidden", message: "Only the owner can add brands." }, 403);
  const { name } = await parseBody(c, nameSchema);
  const db = c.env.DB;
  const slug = slugify(name);
  if (!slug) return c.json({ error: "invalid", message: "Use letters or numbers", fields: { name: "Use letters or numbers" } }, 400);
  const existing = await db.prepare("SELECT id, name, is_hidden FROM brands WHERE name = ? OR slug = ?").bind(name, slug).first<{ id: number; name: string; is_hidden: number }>();
  if (existing) {
    if (existing.is_hidden) await db.prepare("UPDATE brands SET is_hidden = 0 WHERE id = ?").bind(existing.id).run();
    return c.json({ item: { id: existing.id, name: existing.name, models: [] }, existed: true });
  }
  const [ins] = await db.batch([
    db.prepare("INSERT INTO brands (slug, name, sort_order) VALUES (?, ?, 1000) RETURNING id, name").bind(slug, name),
    auditStmt(db, { userId: c.get("user").id, action: "brand_create", entity: "brand", entityId: slug, summary: `Added brand ${name}` }),
    bumpVersionStmt(db, "data_version"),
  ]);
  const row = (ins.results as { id: number; name: string }[])[0];
  return c.json({ item: { ...row, models: [] } }, 201);
});

listingsApi.post("/brands/:id/models", async (c) => {
  if (!(await canAddBrands(c))) return c.json({ error: "forbidden", message: "Only the owner can add models." }, 403);
  const brandId = idParam(c);
  const { name } = await parseBody(c, nameSchema);
  const db = c.env.DB;
  const brand = await db.prepare("SELECT id, name FROM brands WHERE id = ?").bind(brandId).first<{ id: number; name: string }>();
  if (!brand) return c.json({ error: "not_found" }, 404);
  const slug = slugify(name);
  if (!slug) return c.json({ error: "invalid", message: "Use letters or numbers", fields: { name: "Use letters or numbers" } }, 400);
  const existing = await db
    .prepare("SELECT id, name, is_hidden FROM models WHERE brand_id = ? AND (name = ? OR slug = ?)")
    .bind(brandId, name, slug)
    .first<{ id: number; name: string; is_hidden: number }>();
  if (existing) {
    if (existing.is_hidden) await db.prepare("UPDATE models SET is_hidden = 0 WHERE id = ?").bind(existing.id).run();
    return c.json({ item: { id: existing.id, name: existing.name }, existed: true });
  }
  const [ins] = await db.batch([
    db.prepare("INSERT INTO models (brand_id, slug, name) VALUES (?, ?, ?) RETURNING id, name").bind(brandId, slug, name),
    auditStmt(db, { userId: c.get("user").id, action: "model_create", entity: "model", entityId: `${brand.name} ${name}`, summary: `Added model ${brand.name} ${name}` }),
    bumpVersionStmt(db, "data_version"),
  ]);
  return c.json({ item: (ins.results as { id: number; name: string }[])[0] }, 201);
});

// ---------------------------------------------------------------------------
// List

/** Status as people see it: an active advert past its expiry date is expired, even before the nightly job runs. */
const SHOWN_STATUS = "CASE WHEN l.status = 'active' AND l.expires_at <= ?1 THEN 'expired' ELSE l.status END";

listingsApi.get("/", async (c) => {
  const parsed = listingQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "invalid", message: "Check the filters." }, 400);
  const f = parsed.data;
  const t = now();
  const where: string[] = [];
  const args: unknown[] = [t];
  const arg = (v: unknown) => {
    args.push(v);
    return `?${args.length}`;
  };

  const settings = await getSystemSettings(c.env.DB);
  const status = f.status ?? "live";
  if (status === "active" || status === "expired" || status === "deleted") where.push(`${SHOWN_STATUS} = ${arg(status)}`);
  else if (status === "expiring") where.push(`l.status = 'active' AND l.expires_at > ?1 AND l.expires_at <= ${arg(t + settings.expiringSoonDays * DAY_MS)}`);
  else if (status === "featured") where.push("l.status = 'active' AND l.expires_at > ?1 AND l.featured_until > ?1");
  else if (status !== "all") where.push("l.status <> 'deleted'");
  if (f.type) where.push(`l.type = ${arg(f.type)}`);
  if (f.dealer) where.push(`l.dealer_id = ${arg(f.dealer)}`);
  if (f.created_by) where.push(`l.created_by = ${arg(f.created_by)}`);
  if (f.q) {
    const q = f.q.toUpperCase();
    const stock = /^(CF-?)?\d{1,6}$/.test(q) ? `CF-${q.replace(/\D/g, "").padStart(5, "0")}` : null;
    const like = arg(`%${f.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    where.push(
      `(${stock ? `l.stock_number = ${arg(stock)} OR ` : ""}l.title LIKE ${like} ESCAPE '\\' OR b.name LIKE ${like} ESCAPE '\\'
        OR m.name LIKE ${like} ESCAPE '\\' OR d.name LIKE ${like} ESCAPE '\\' OR l.variant LIKE ${like} ESCAPE '\\')`,
    );
  }
  const order = {
    newest: "l.last_listed_at DESC, l.id DESC",
    expiring: "l.expires_at ASC, l.id",
    purge: `COALESCE(l.purge_at, l.expires_at + ${settings.graceDays * DAY_MS}) ASC, l.id`,
    price_high: "COALESCE(l.price, l.price_per_day) DESC NULLS LAST, l.id DESC",
    price_low: "COALESCE(l.price, l.price_per_day) ASC NULLS LAST, l.id DESC",
    stock: "l.id DESC",
  }[f.sort ?? "newest"];
  const page = f.page ?? 1;
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const from = `FROM listings l JOIN dealers d ON d.id = l.dealer_id
    LEFT JOIN brands b ON b.id = l.brand_id LEFT JOIN models m ON m.id = l.model_id
    LEFT JOIN users u ON u.id = l.created_by`;

  const db = c.env.DB;
  const [rows, total] = await db.batch([
    db
      .prepare(
        `SELECT l.id, l.stock_number, l.type, l.title, ${SHOWN_STATUS} AS status, l.price, l.price_per_day,
                l.dealer_id, d.name AS dealer_name, d.is_active AS dealer_active,
                CASE WHEN d.phone_1_whatsapp = 1 THEN d.phone_1 WHEN d.phone_2_whatsapp = 1 THEN d.phone_2 END AS dealer_whatsapp,
                l.last_listed_at, l.expires_at, l.purge_at, l.featured_until,
                (SELECT key_thumb FROM listing_photos WHERE listing_id = l.id ORDER BY sort_order LIMIT 1) AS thumb,
                (SELECT count(*) FROM listing_photos WHERE listing_id = l.id) AS photo_count,
                COALESCE(NULLIF(u.name, ''), u.email) AS created_by_name
           ${from} ${whereSql} ORDER BY ${order} LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`,
      )
      .bind(...args),
    // Numbered parameters: binding is fine while the WHERE uses any of them, but
    // with no parameter in it at all, SQLite expects none.
    db.prepare(`SELECT count(*) AS n ${from} ${whereSql}`).bind(...(whereSql.includes("?") ? args : [])),
  ]);
  return c.json({ items: rows.results as unknown as AdminListingRow[], total: (total.results[0] as { n: number }).n, page, page_size: PAGE });
});

// ---------------------------------------------------------------------------
// Lifecycle actions (brief 5). Each takes { ids } so rows, bulk selections and
// a dealer's "Renew all" use the same code.

listingsApi.post("/renew", async (c) => {
  const { ids } = await parseBody(c, idsSchema);
  const s = await getSystemSettings(c.env.DB);
  const items = await renewListings(c.env.DB, ids, { now: now(), advertDays: s.advertDays, userId: c.get("user").id });
  return c.json({ items });
});

listingsApi.post("/bin", async (c) => {
  const { ids } = await parseBody(c, idsSchema);
  const s = await getSystemSettings(c.env.DB);
  const stocks = await moveToBin(c.env.DB, ids, { now: now(), graceDays: s.graceDays, userId: c.get("user").id });
  return c.json({ stocks });
});

/** Deletes for good, now. Only adverts already expired or in the bin; live ones are skipped. */
listingsApi.post("/purge", async (c) => {
  const { ids } = await parseBody(c, idsSchema);
  const stocks = await purgeNow(c.env.DB, c.env.BUCKET, ids, { now: now(), userId: c.get("user").id, origin: new URL(c.req.url).origin });
  return c.json({ stocks });
});

/**
 * Paid placement in the home page slideshow (payment is arranged offline).
 * Days are added to a placement that is still running, like renewing.
 */
listingsApi.post("/:id/feature", async (c) => {
  const id = idParam(c);
  const { days } = await parseBody(c, featureSchema);
  const db = c.env.DB;
  const t = now();
  const row = await db
    .prepare("SELECT stock_number, status, expires_at, featured_until FROM listings WHERE id = ?")
    .bind(id)
    .first<{ stock_number: string; status: string; expires_at: number; featured_until: number | null }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  if (days > 0 && (row.status !== "active" || row.expires_at <= t)) {
    return c.json({ error: "invalid", message: "Only live adverts can be featured. Renew it first." }, 409);
  }
  const running = row.featured_until != null && row.featured_until > t;
  const until = days === 0 ? null : (running ? row.featured_until! : t) + days * DAY_MS;
  const summary =
    days === 0
      ? `${row.stock_number}: removed from the home page slideshow`
      : `${row.stock_number}: ${running ? "slideshow extended" : "featured in the home page slideshow"} by ${days} days, until ${new Date(until!).toISOString().slice(0, 10)}`;
  await db.batch([
    // SET expressions see the row as it was, so featured_at is kept for a running placement.
    db
      .prepare(
        `UPDATE listings SET featured_until = ?1,
                featured_at = CASE WHEN ?1 IS NULL THEN NULL WHEN featured_until > ?2 THEN featured_at ELSE ?2 END
          WHERE id = ?3`,
      )
      .bind(until, t, id),
    auditStmt(db, { userId: c.get("user").id, action: "listing_feature", entity: "listing", entityId: id, summary }),
    bumpVersionStmt(db, "data_version"),
  ]);
  return c.json({ featured_until: until });
});

/** People who have created adverts, for the "Created by" filter. */
listingsApi.get("/creators", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, COALESCE(NULLIF(u.name, ''), u.email) AS name FROM users u
      WHERE EXISTS (SELECT 1 FROM listings l WHERE l.created_by = u.id) ORDER BY name`,
  ).all();
  return c.json({ items: results });
});

// ---------------------------------------------------------------------------
// One advert

async function loadListing(db: D1Database, id: number): Promise<AdminListing | null> {
  const row = await db
    .prepare(
      `SELECT l.*, COALESCE(NULLIF(cu.name, ''), cu.email) AS created_by_name, COALESCE(NULLIF(uu.name, ''), uu.email) AS updated_by_name,
              b.name AS brand_name, m.name AS model_name, d.name AS dealer_name
         FROM listings l LEFT JOIN users cu ON cu.id = l.created_by LEFT JOIN users uu ON uu.id = l.updated_by
         LEFT JOIN brands b ON b.id = l.brand_id LEFT JOIN models m ON m.id = l.model_id JOIN dealers d ON d.id = l.dealer_id
        WHERE l.id = ?`,
    )
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row) return null;
  const [photos, features] = await db.batch([
    db.prepare("SELECT id, key_full, key_thumb, width, height FROM listing_photos WHERE listing_id = ? ORDER BY sort_order, id").bind(id),
    db.prepare("SELECT feature_id FROM listing_features WHERE listing_id = ?").bind(id),
  ]);
  let contact: AdminListing["contact_override"] = null;
  try {
    const v = row.contact_override ? JSON.parse(row.contact_override as string) : null;
    contact = Array.isArray(v) && v.length ? v : null;
  } catch {
    contact = null;
  }
  const { views: _views, created_by: _cb, updated_by: _ub, last_listed_at: _ll, ...rest } = row;
  return {
    ...(rest as unknown as AdminListing),
    available_24_7: row.available_24_7 === 1,
    contact_override: contact,
    feature_ids: (features.results as { feature_id: number }[]).map((f) => f.feature_id),
    photos: photos.results as unknown as AdminPhoto[],
  };
}

listingsApi.get("/:id", async (c) => {
  const item = await loadListing(c.env.DB, idParam(c));
  if (!item) return c.json({ error: "not_found" }, 404);
  return c.json({ item });
});

// ---------------------------------------------------------------------------
// Create and edit

interface Checked {
  data: ListingData;
  title: string;
  uploads: { id: string; key_full: string; key_thumb: string; key_medium: string | null; width: number; height: number }[];
}

/** Checks every id in the form points at something real, and builds the title. */
async function check(c: Context<AppEnv>, input: ListingData, listingId: number | null): Promise<Checked> {
  const db = c.env.DB;
  const me = c.get("user");
  const data = applyType(input);
  const settings = await getSystemSettings(db);
  if (data.photos.length > settings.maxPhotos) throw new Refused("photos", `Up to ${settings.maxPhotos} photos per advert`);

  const dealer = await db.prepare("SELECT id FROM dealers WHERE id = ?").bind(data.dealer_id).first();
  if (!dealer) throw new Refused("dealer_id", "That dealer no longer exists. Choose another.");

  let brandName: string | null = null;
  let modelName: string | null = null;
  if (data.brand_id) {
    const r = await db
      .prepare("SELECT b.name AS brand, m.name AS model, m.brand_id FROM brands b LEFT JOIN models m ON m.id = ? WHERE b.id = ?")
      .bind(data.model_id, data.brand_id)
      .first<{ brand: string; model: string | null; brand_id: number | null }>();
    if (!r) throw new Refused("brand_id", "Choose the brand again");
    if (data.model_id && r.brand_id !== data.brand_id) throw new Refused("model_id", `Choose a ${r.brand} model`);
    brandName = r.brand;
    modelName = r.model;
  }
  if (data.body_type_id && !(await db.prepare("SELECT 1 FROM body_types WHERE id = ?").bind(data.body_type_id).first())) {
    throw new Refused("body_type_id", "Choose the body type again");
  }
  if (data.service_category_id) {
    // Services take a service category, parts adverts a parts category.
    const kind = data.type === "parts_offer" ? "parts" : "service";
    if (!(await db.prepare("SELECT 1 FROM service_categories WHERE id = ? AND kind = ?").bind(data.service_category_id, kind).first())) {
      throw new Refused("service_category_id", kind === "parts" ? "Choose the category again" : "Choose the kind of service again");
    }
  }
  data.feature_ids = [...new Set(data.feature_ids)];
  if (data.feature_ids.length) {
    // New ticks must be visible features; features already on the advert stay even if hidden since.
    const { results } = await db
      .prepare(
        `SELECT id FROM features WHERE id IN (${marks(data.feature_ids.length)})
           AND (is_hidden = 0 OR id IN (SELECT feature_id FROM listing_features WHERE listing_id = ?))`,
      )
      .bind(...data.feature_ids, listingId ?? 0)
      .all<{ id: number }>();
    data.feature_ids = results.map((r) => r.id);
  }

  const uploadIds = data.photos.flatMap((p) => ("upload" in p ? [p.upload] : []));
  let uploads: Checked["uploads"] = [];
  if (uploadIds.length) {
    const { results } = await db
      .prepare(`SELECT id, key_full, key_thumb, key_medium, width, height FROM uploads WHERE user_id = ? AND id IN (${marks(uploadIds.length)})`)
      .bind(me.id, ...uploadIds)
      .all<Checked["uploads"][number]>();
    if (results.length !== uploadIds.length) throw new Refused("photos", "A photo didn't finish uploading. Remove it and add it again.");
    uploads = results;
  }
  const photoIds = data.photos.flatMap((p) => ("id" in p ? [p.id] : []));
  if (photoIds.length) {
    const { results } = await db
      .prepare(`SELECT id FROM listing_photos WHERE listing_id = ? AND id IN (${marks(photoIds.length)})`)
      .bind(listingId ?? 0, ...photoIds)
      .all();
    if (results.length !== photoIds.length) throw new Refused("photos", "The photos changed in another tab. Reload and try again.", 409);
  }

  const vehicle = data.type === "vehicle_sale" || data.type === "rental";
  const title = data.title ?? (vehicle ? vehicleTitle(brandName, modelName, data.year) : "");
  if (!title) throw new Refused("title", "Enter a title");
  return { data, title, uploads };
}

type Moved = { key_full: string; key_thumb: string; key_medium: string | null };

/** Copies staged uploads into the advert's folder. Returns the new photo keys by upload id. */
async function moveUploads(bucket: R2Bucket, listingId: number, uploads: Checked["uploads"]) {
  const moved = new Map<string, Moved>();
  await Promise.all(
    uploads.map(async (u) => {
      const name = (k: string) => `listings/${listingId}/${k.slice("uploads/".length)}`;
      const keys: Moved = { key_full: name(u.key_full), key_thumb: name(u.key_thumb), key_medium: u.key_medium ? name(u.key_medium) : null };
      const ok =
        (await copyObject(bucket, u.key_full, keys.key_full)) &&
        (await copyObject(bucket, u.key_thumb, keys.key_thumb)) &&
        (!u.key_medium || (await copyObject(bucket, u.key_medium, keys.key_medium!)));
      if (!ok) throw new Refused("photos", "A photo went missing while saving. Remove it and add it again.");
      moved.set(u.id, keys);
    }),
  );
  return moved;
}

const FIELDS = [
  "type", "dealer_id", "brand_id", "model_id", "price", "price_per_day", "variant", "body_type_id", "year", "mileage_km",
  "transmission", "fuel", "engine_cc", "drive", "driving_side", "colour", "condition", "previous_owners", "service_history",
  "extra_notes", "service_category_id", "area_served", "description",
] as const;

const fieldValues = (d: ListingData, title: string) => [
  ...FIELDS.map((k) => d[k] ?? null),
  title,
  d.available_24_7 ? 1 : 0,
  d.contact_override ? JSON.stringify(d.contact_override) : null,
];

/** Statements that write the photo rows, features and clear the used uploads. */
function childStatements(db: D1Database, listingId: number, d: ListingData, checked: Checked, moved: Map<string, Moved>) {
  const stmts: D1PreparedStatement[] = [];
  const uploadsById = new Map(checked.uploads.map((u) => [u.id, u]));
  d.photos.forEach((p, i) => {
    if ("id" in p) {
      stmts.push(db.prepare("UPDATE listing_photos SET sort_order = ? WHERE id = ? AND listing_id = ?").bind(i, p.id, listingId));
    } else {
      const u = uploadsById.get(p.upload)!;
      const keys = moved.get(p.upload)!;
      stmts.push(
        db
          .prepare("INSERT INTO listing_photos (listing_id, key_full, key_thumb, key_medium, width, height, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(listingId, keys.key_full, keys.key_thumb, keys.key_medium, u.width, u.height, i),
      );
    }
  });
  stmts.push(db.prepare("DELETE FROM listing_features WHERE listing_id = ?").bind(listingId));
  for (const f of d.feature_ids) stmts.push(db.prepare("INSERT INTO listing_features (listing_id, feature_id) VALUES (?, ?)").bind(listingId, f));
  if (checked.uploads.length) {
    stmts.push(db.prepare(`DELETE FROM uploads WHERE id IN (${marks(checked.uploads.length)})`).bind(...checked.uploads.map((u) => u.id)));
  }
  return stmts;
}

listingsApi.post("/", async (c) => {
  const input = await parseBody(c, listingInputSchema);
  const me = c.get("user");
  const db = c.env.DB;
  let checked: Checked;
  try {
    checked = await check(c, input, null);
  } catch (e) {
    if (e instanceof Refused) return refuse(c, e);
    throw e;
  }
  const { data, title } = checked;
  const settings = await getSystemSettings(db);
  const stock = await nextStockNumber(db);
  const t = now();

  const inserted = await db
    .prepare(
      `INSERT INTO listings (${FIELDS.join(", ")}, title, available_24_7, contact_override, stock_number, status,
         published_at, last_listed_at, expires_at, created_by, updated_by, created_at, updated_at)
       VALUES (${marks(FIELDS.length + 3)}, ?, 'active', ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .bind(...fieldValues(data, title), stock, t, t, t + settings.advertDays * DAY_MS, me.id, me.id, t, t)
    .first<{ id: number }>();
  const id = inserted!.id;

  let moved: Awaited<ReturnType<typeof moveUploads>>;
  try {
    moved = await moveUploads(c.env.BUCKET, id, checked.uploads);
    await db.batch([
      ...childStatements(db, id, data, checked, moved),
      auditStmt(db, { userId: me.id, action: "listing_create", entity: "listing", entityId: stock, summary: `Published ${stock} ${title} (${LISTING_TYPE_LABELS[data.type]})` }),
      bumpVersionStmt(db, "data_version"),
    ]);
  } catch (e) {
    // Undo: remove the half-made advert and anything copied for it. The stock number is not reused.
    const copied = await c.env.BUCKET.list({ prefix: `listings/${id}/` });
    await deleteKeys(c.env.BUCKET, copied.objects.map((o) => o.key));
    await db.prepare("DELETE FROM listings WHERE id = ?").bind(id).run();
    if (e instanceof Refused) return refuse(c, e);
    throw e;
  }
  c.executionCtx.waitUntil(deleteKeys(c.env.BUCKET, checked.uploads.flatMap(photoKeys)));
  return c.json({ item: await loadListing(db, id) }, 201);
});

listingsApi.put("/:id", async (c) => {
  const id = idParam(c);
  const input = await parseBody(c, listingInputSchema);
  const me = c.get("user");
  const db = c.env.DB;
  const current = await db.prepare("SELECT id, stock_number, status, updated_at FROM listings WHERE id = ?").bind(id).first<{ id: number; stock_number: string; status: string; updated_at: number }>();
  if (!current) return c.json({ error: "not_found" }, 404);
  if (current.status === "deleted") return c.json({ error: "deleted", message: "This advert is in the bin. Restore it before editing." }, 409);

  let checked: Checked;
  try {
    checked = await check(c, input, id);
  } catch (e) {
    if (e instanceof Refused) return refuse(c, e);
    throw e;
  }
  const { data, title } = checked;
  const keep = new Set(data.photos.flatMap((p) => ("id" in p ? [p.id] : [])));
  const { results: oldPhotos } = await db
    .prepare("SELECT id, key_full, key_thumb, key_medium FROM listing_photos WHERE listing_id = ?")
    .bind(id)
    .all<{ id: number; key_full: string; key_thumb: string; key_medium: string | null }>();
  const removed = oldPhotos.filter((p) => !keep.has(p.id));

  let moved: Awaited<ReturnType<typeof moveUploads>>;
  try {
    moved = await moveUploads(c.env.BUCKET, id, checked.uploads);
  } catch (e) {
    if (e instanceof Refused) return refuse(c, e);
    throw e;
  }
  const newKeys = [...moved.values()].flatMap(photoKeys);
  try {
    await db.batch([
      db
        .prepare(`UPDATE listings SET ${FIELDS.map((f) => `${f} = ?`).join(", ")}, title = ?, available_24_7 = ?, contact_override = ?, updated_by = ?, updated_at = ? WHERE id = ?`)
        .bind(...fieldValues(data, title), me.id, now(), id),
      ...(removed.length ? [db.prepare(`DELETE FROM listing_photos WHERE id IN (${marks(removed.length)})`).bind(...removed.map((p) => p.id))] : []),
      ...childStatements(db, id, data, checked, moved),
      auditStmt(db, {
        userId: me.id,
        action: "listing_update",
        entity: "listing",
        entityId: current.stock_number,
        summary: `Edited ${current.stock_number} ${title}${removed.length || moved.size ? ` (photos: ${moved.size} added, ${removed.length} removed)` : ""}`,
      }),
      bumpVersionStmt(db, "data_version"),
    ]);
  } catch (e) {
    await deleteKeys(c.env.BUCKET, newKeys);
    throw e;
  }
  c.executionCtx.waitUntil(
    Promise.all([
      deleteKeys(c.env.BUCKET, removed.flatMap(photoKeys), new URL(c.req.url).origin),
      deleteKeys(c.env.BUCKET, checked.uploads.flatMap(photoKeys)),
    ]),
  );
  return c.json({ item: await loadListing(db, id) });
});
