// Dealers (brief 3.1, 8.3): list with counts, detail with adverts, create,
// edit, deactivate (hides their adverts on the site), delete.
import { Hono } from "hono";
import type { AppEnv } from "../types";
import { requirePermission } from "../lib/auth";
import { auditStmt, bumpVersionStmt, now } from "../lib/db";
import { purgeListings } from "../lib/r2";
import { renewListings } from "../lib/lifecycle";
import { getSystemSettings } from "../lib/settings";
import { idParam, parseBody } from "../lib/validate";
import { DEALER_TYPES } from "../../src/shared/constants";
import { slugify } from "../../src/shared/format";
import { dealerActiveSchema, dealerInputSchema, type AdminDealer, type AdminDealerListItem, type DealerData } from "../../src/shared/schemas/dealer";

export const dealersApi = new Hono<AppEnv>();

dealersApi.use("*", requirePermission("dealers.manage"));

const COLUMNS = `id, slug, name, type, phone_1, phone_1_call, phone_1_whatsapp, phone_2, phone_2_call, phone_2_whatsapp,
  location, address, about, internal_notes, is_active, created_at, updated_at`;

/** "kgosi-motors", then "kgosi-motors-2" and so on if taken. Set once; links keep working after a rename. */
async function uniqueSlug(db: D1Database, name: string): Promise<string> {
  const base = slugify(name).slice(0, 60) || "dealer";
  const { results } = await db
    .prepare("SELECT slug FROM dealers WHERE slug = ? OR slug LIKE ?")
    .bind(base, `${base}-%`)
    .all<{ slug: string }>();
  const taken = new Set(results.map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

const bindDealer = (d: DealerData) => [
  d.name, d.type,
  d.phone_1, d.phone_1_call ? 1 : 0, d.phone_1_whatsapp ? 1 : 0,
  d.phone_2, d.phone_2 && d.phone_2_call ? 1 : 0, d.phone_2 && d.phone_2_whatsapp ? 1 : 0,
  d.location, d.address, d.about, d.internal_notes,
];

dealersApi.get("/", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 80);
  const type = c.req.query("type");
  const status = c.req.query("status"); // active | inactive | (all)
  const where: string[] = [];
  const args: unknown[] = [now(), now()];
  if (q) {
    where.push("(d.name LIKE ? ESCAPE '\\' OR d.phone_1 LIKE ? OR d.phone_2 LIKE ? OR d.location LIKE ? ESCAPE '\\')");
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const digits = q.replace(/\D/g, "");
    const phoneLike = digits.length >= 3 ? `%${digits}%` : "\u0000";
    args.push(like, phoneLike, phoneLike, like);
  }
  if (type && (DEALER_TYPES as readonly string[]).includes(type)) {
    where.push("d.type = ?");
    args.push(type);
  }
  if (status === "active") where.push("d.is_active = 1");
  if (status === "inactive") where.push("d.is_active = 0");

  const { results } = await c.env.DB.prepare(
    `SELECT d.id, d.slug, d.name, d.type, d.phone_1, d.location, d.is_active,
            (SELECT count(*) FROM listings l WHERE l.dealer_id = d.id AND l.status = 'active' AND l.expires_at > ?) AS active_count,
            (SELECT count(*) FROM listings l WHERE l.dealer_id = d.id AND (l.status = 'expired' OR (l.status = 'active' AND l.expires_at <= ?))) AS expired_count
       FROM dealers d ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY d.is_active DESC, d.name COLLATE NOCASE LIMIT 500`,
  )
    .bind(...args)
    .all<AdminDealerListItem>();
  return c.json({ items: results });
});

/** Short list for the advert form's dealer picker. */
dealersApi.get("/options", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, slug, name, type, location, is_active, phone_1, phone_1_call, phone_1_whatsapp, phone_2, phone_2_call, phone_2_whatsapp
       FROM dealers ORDER BY is_active DESC, name COLLATE NOCASE`,
  ).all();
  return c.json({ items: results });
});

dealersApi.get("/:id", async (c) => {
  const id = idParam(c);
  const db = c.env.DB;
  const dealer = await db.prepare(`SELECT ${COLUMNS} FROM dealers WHERE id = ?`).bind(id).first<AdminDealer>();
  if (!dealer) return c.json({ error: "not_found" }, 404);
  const { results } = await db
    .prepare(
      `SELECT l.id, l.stock_number, l.type, l.title, l.status, l.price, l.price_per_day, l.expires_at, l.purge_at,
              (SELECT key_thumb FROM listing_photos WHERE listing_id = l.id ORDER BY sort_order LIMIT 1) AS thumb
         FROM listings l WHERE l.dealer_id = ? ORDER BY l.last_listed_at DESC`,
    )
    .bind(id)
    .all();
  return c.json({ item: dealer, listings: results });
});

dealersApi.post("/", async (c) => {
  const d = await parseBody(c, dealerInputSchema);
  const me = c.get("user");
  const db = c.env.DB;
  const slug = await uniqueSlug(db, d.name);
  const t = now();
  const [inserted] = await db.batch([
    db
      .prepare(
        `INSERT INTO dealers (name, type, phone_1, phone_1_call, phone_1_whatsapp, phone_2, phone_2_call, phone_2_whatsapp,
           location, address, about, internal_notes, slug, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?) RETURNING ${COLUMNS}`,
      )
      .bind(...bindDealer(d), slug, t, t),
    auditStmt(db, { userId: me.id, action: "dealer_create", entity: "dealer", entityId: slug, summary: `Added dealer ${d.name}` }),
  ]);
  return c.json({ item: (inserted.results as AdminDealer[])[0] }, 201);
});

dealersApi.put("/:id", async (c) => {
  const id = idParam(c);
  const d = await parseBody(c, dealerInputSchema);
  const me = c.get("user");
  const db = c.env.DB;
  const [updated] = await db.batch([
    db
      .prepare(
        `UPDATE dealers SET name = ?, type = ?, phone_1 = ?, phone_1_call = ?, phone_1_whatsapp = ?, phone_2 = ?, phone_2_call = ?,
           phone_2_whatsapp = ?, location = ?, address = ?, about = ?, internal_notes = ?, updated_at = ?
         WHERE id = ? RETURNING ${COLUMNS}`,
      )
      .bind(...bindDealer(d), now(), id),
    auditStmt(db, { userId: me.id, action: "dealer_update", entity: "dealer", entityId: id, summary: `Edited dealer ${d.name}` }, { onlyIfChanged: true }),
    bumpVersionStmt(db, "data_version"),
  ]);
  const item = (updated.results as AdminDealer[])[0];
  if (!item) return c.json({ error: "not_found" }, 404);
  return c.json({ item });
});

/** Deactivate hides every advert of theirs on the site; reactivate shows them again. */
dealersApi.patch("/:id", async (c) => {
  const id = idParam(c);
  const { is_active } = await parseBody(c, dealerActiveSchema);
  const me = c.get("user");
  const db = c.env.DB;
  const [updated] = await db.batch([
    db.prepare(`UPDATE dealers SET is_active = ?, updated_at = ? WHERE id = ? AND is_active <> ? RETURNING ${COLUMNS}`).bind(is_active ? 1 : 0, now(), id, is_active ? 1 : 0),
    auditStmt(
      db,
      { userId: me.id, action: is_active ? "dealer_reactivate" : "dealer_deactivate", entity: "dealer", entityId: id, summary: is_active ? "Reactivated dealer" : "Deactivated dealer; their adverts are hidden" },
      { onlyIfChanged: true },
    ),
    bumpVersionStmt(db, "data_version"),
  ]);
  const item = (updated.results as AdminDealer[])[0] ?? (await db.prepare(`SELECT ${COLUMNS} FROM dealers WHERE id = ?`).bind(id).first<AdminDealer>());
  if (!item) return c.json({ error: "not_found" }, 404);
  return c.json({ item });
});

/** "Renew all", for when a dealer pays for everything at once: live adverts gain the days, expired ones come back. */
dealersApi.post("/:id/renew-all", async (c) => {
  const id = idParam(c);
  const db = c.env.DB;
  const { results } = await db.prepare("SELECT id FROM listings WHERE dealer_id = ? AND status IN ('active', 'expired')").bind(id).all<{ id: number }>();
  if (!results.length) return c.json({ items: [] });
  const s = await getSystemSettings(db);
  const items = await renewListings(db, results.map((r) => r.id), { now: now(), advertDays: s.advertDays, userId: c.get("user").id });
  return c.json({ items });
});

/**
 * Delete. Refused with 409 and the advert count if they have adverts, unless
 * ?with_adverts=<count> confirms the exact number being deleted with them.
 */
dealersApi.delete("/:id", async (c) => {
  const id = idParam(c);
  const me = c.get("user");
  const db = c.env.DB;
  const dealer = await db.prepare("SELECT id, name, slug FROM dealers WHERE id = ?").bind(id).first<{ id: number; name: string; slug: string }>();
  if (!dealer) return c.json({ error: "not_found" }, 404);

  const { results } = await db.prepare("SELECT id FROM listings WHERE dealer_id = ?").bind(id).all<{ id: number }>();
  const count = results.length;
  if (count > 0) {
    if (c.req.query("with_adverts") !== String(count)) {
      return c.json(
        { error: "has_adverts", count, message: `${dealer.name} has ${count} advert${count === 1 ? "" : "s"}. Delete them too, or deactivate the dealer instead.` },
        409,
      );
    }
    await purgeListings(db, c.env.BUCKET, results.map((r) => r.id), new URL(c.req.url).origin);
  }

  // The NOT EXISTS guard stops a delete if an advert was added in between.
  const [deleted] = await db.batch([
    db.prepare("DELETE FROM dealers WHERE id = ? AND NOT EXISTS (SELECT 1 FROM listings WHERE dealer_id = ?)").bind(id, id),
    auditStmt(
      db,
      { userId: me.id, action: "dealer_delete", entity: "dealer", entityId: dealer.slug, summary: count ? `Deleted dealer ${dealer.name} and ${count} advert${count === 1 ? "" : "s"}` : `Deleted dealer ${dealer.name}` },
      { onlyIfChanged: true },
    ),
    bumpVersionStmt(db, "data_version"),
  ]);
  if (!deleted.meta.changes) return c.json({ error: "has_adverts", message: "An advert was just added for this dealer. Try again." }, 409);
  return c.body(null, 204);
});
