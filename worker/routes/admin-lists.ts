// Managed lists (Owner, brief 3.4): brands, models, body types, service
// categories, parts categories, feature groups and features. The Owner can add, rename, reorder
// and hide items. Nothing is deleted: hiding keeps an item on old adverts but
// removes it from the advert form. Slugs and feature
// keys never change on rename, so saved searches and links keep working.
//
// Table and column names come only from the fixed LISTS map below, never from
// the request; every value is a bound parameter.
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { requirePermission } from "../lib/auth";
import { auditStmt, bumpVersionStmt } from "../lib/db";
import { idParam, parseBody } from "../lib/validate";
import { slugify } from "../../src/shared/format";

export const listsApi = new Hono<AppEnv>();
listsApi.use("*", requirePermission("settings.manage"));

const LISTS = {
  brands: { table: "brands", slug: "slug", parent: null, ordered: true, noun: "brand", usage: "SELECT brand_id AS id, count(*) AS n FROM listings WHERE status <> 'deleted' GROUP BY brand_id" },
  models: { table: "models", slug: "slug", parent: "brand_id", ordered: false, noun: "model", usage: "SELECT model_id AS id, count(*) AS n FROM listings WHERE status <> 'deleted' GROUP BY model_id" },
  body_types: { table: "body_types", slug: "slug", parent: null, ordered: true, noun: "body type", usage: "SELECT body_type_id AS id, count(*) AS n FROM listings WHERE status <> 'deleted' GROUP BY body_type_id" },
  service_categories: { table: "service_categories", slug: "slug", parent: null, ordered: true, kind: "service", noun: "service category", usage: "SELECT service_category_id AS id, count(*) AS n FROM listings WHERE status <> 'deleted' GROUP BY service_category_id" },
  // Parts categories share the table (and listings.service_category_id) with
  // service categories; the kind column keeps the two lists apart.
  part_categories: { table: "service_categories", slug: "slug", parent: null, ordered: true, kind: "parts", noun: "parts category", usage: "SELECT service_category_id AS id, count(*) AS n FROM listings WHERE status <> 'deleted' GROUP BY service_category_id" },
  feature_groups: { table: "feature_groups", slug: "slug", parent: null, ordered: true, noun: "feature group", usage: "SELECT group_id AS id, count(*) AS n FROM features GROUP BY group_id" },
  features: { table: "features", slug: "key", parent: "group_id", ordered: true, noun: "feature", usage: "SELECT feature_id AS id, count(*) AS n FROM listing_features GROUP BY feature_id" },
} as const;
type ListName = keyof typeof LISTS;
type ListDef = (typeof LISTS)[ListName] & { kind?: "service" | "parts" };
const def = (l: ListName): ListDef => LISTS[l];
/** Fixed SQL fragment limiting a shared table to one list's rows. */
const kindSql = (l: ListName, glue: "WHERE" | "AND") => (def(l).kind ? ` ${glue} kind = '${def(l).kind}'` : "");
const PARENT_TABLE = { brand_id: "brands", group_id: "feature_groups" } as const;

const listOf = (v: string): ListName | null => (Object.hasOwn(LISTS, v) ? (v as ListName) : null);

const name = z.string().trim().min(1, "Add a name").max(60, "Keep it under 60 characters");
const createSchema = z.object({ name, parent_id: z.number().int().positive().optional() });
const patchSchema = z
  .object({ name: name.optional(), hidden: z.boolean().optional() })
  .refine((v) => v.name !== undefined || v.hidden !== undefined, "Nothing to change");
const orderSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(500) });

type Row = { id: number; name: string; slug: string; parent_id: number | null; sort_order: number; is_hidden: number };

function selectSql(l: ListName) {
  const d = LISTS[l];
  return `SELECT id, name, ${d.slug} AS slug, ${d.parent ?? "NULL"} AS parent_id, ${d.ordered ? "sort_order" : "0"} AS sort_order, is_hidden FROM ${d.table}`;
}

/** Everything, hidden items included, with how often each is used. */
listsApi.get("/", async (c) => {
  const db = c.env.DB;
  const names = Object.keys(LISTS) as ListName[];
  const res = await db.batch(
    names.flatMap((l) => [
      db.prepare(`${selectSql(l)}${kindSql(l, "WHERE")} ORDER BY ${LISTS[l].ordered ? "sort_order, " : ""}name`),
      db.prepare(LISTS[l].usage),
    ]),
  );
  const out: Record<string, unknown[]> = {};
  names.forEach((l, i) => {
    const used = new Map((res[i * 2 + 1].results as { id: number; n: number }[]).map((r) => [r.id, r.n]));
    out[l] = (res[i * 2].results as Row[]).map((r) => ({ ...r, is_hidden: !!r.is_hidden, used: used.get(r.id) ?? 0 }));
  });
  return c.json(out);
});

listsApi.post("/:list", async (c) => {
  const l = listOf(c.req.param("list"));
  if (!l) return c.json({ error: "not_found" }, 404);
  const d = LISTS[l];
  const v = await parseBody(c, createSchema);
  const db = c.env.DB;
  const slug = slugify(v.name);
  if (!slug) return c.json({ error: "invalid", message: "Use letters or numbers", fields: { name: "Use letters or numbers" } }, 400);

  if (d.parent) {
    if (!v.parent_id) return c.json({ error: "invalid", message: "Choose where it belongs", fields: { parent_id: "Choose where it belongs" } }, 400);
    const parent = await db.prepare(`SELECT id FROM ${PARENT_TABLE[d.parent]} WHERE id = ?`).bind(v.parent_id).first();
    if (!parent) return c.json({ error: "invalid", message: "Choose where it belongs", fields: { parent_id: "Choose where it belongs" } }, 400);
  }
  // Models are unique per brand; everything else (features included) is unique across the list.
  const scope = l === "models" ? " AND brand_id = ?" : "";
  const dupe = await db
    .prepare(`SELECT id FROM ${d.table} WHERE (name = ? COLLATE NOCASE OR ${d.slug} = ?)${scope}`)
    .bind(...[v.name, slug, ...(l === "models" ? [v.parent_id] : [])])
    .first();
  if (dupe) return c.json({ error: "invalid", message: `That ${d.noun} is already on the list`, fields: { name: `That ${d.noun} is already on the list` } }, 409);

  const kind = def(l).kind;
  const cols = [d.slug, "name", ...(d.parent ? [d.parent] : []), ...(kind ? ["kind"] : []), ...(d.ordered ? ["sort_order"] : [])];
  const vals: (string | number)[] = [slug, v.name, ...(d.parent ? [v.parent_id!] : []), ...(kind ? [kind] : [])];
  const orderExpr = d.ordered
    ? `, (SELECT COALESCE(MAX(sort_order), 0) + 10 FROM ${d.table}${d.parent ? ` WHERE ${d.parent} = ?` : kindSql(l, "WHERE")})`
    : "";
  if (d.ordered && d.parent) vals.push(v.parent_id!);
  const placeholders = [d.slug, "name", ...(d.parent ? [d.parent] : []), ...(kind ? ["kind"] : [])].map(() => "?").join(", ");
  const [ins] = await db.batch([
    db.prepare(`INSERT INTO ${d.table} (${cols.join(", ")}) VALUES (${placeholders}${orderExpr}) RETURNING id`).bind(...vals),
    auditStmt(db, { userId: c.get("user").id, action: "list_add", entity: l, entityId: slug, summary: `Added ${d.noun} ${v.name}` }),
    bumpVersionStmt(db, "data_version"),
  ]);
  return c.json({ id: (ins.results[0] as { id: number }).id }, 201);
});

listsApi.patch("/:list/:id", async (c) => {
  const l = listOf(c.req.param("list"));
  if (!l) return c.json({ error: "not_found" }, 404);
  const d = LISTS[l];
  const id = idParam(c);
  const v = await parseBody(c, patchSchema);
  const db = c.env.DB;
  const row = await db.prepare(`${selectSql(l)} WHERE id = ?${kindSql(l, "AND")}`).bind(id).first<Row>();
  if (!row) return c.json({ error: "not_found" }, 404);

  if (v.name !== undefined && v.name !== row.name) {
    const scope = l === "models" ? " AND brand_id = ?" : "";
    const dupe = await db
      .prepare(`SELECT id FROM ${d.table} WHERE name = ? COLLATE NOCASE AND id <> ?${scope}`)
      .bind(...[v.name, id, ...(l === "models" ? [row.parent_id] : [])])
      .first();
    if (dupe) return c.json({ error: "invalid", message: `That ${d.noun} is already on the list`, fields: { name: `That ${d.noun} is already on the list` } }, 409);
  }
  const nextName = v.name ?? row.name;
  const nextHidden = v.hidden ?? !!row.is_hidden;
  const what = [
    nextName !== row.name && `renamed ${row.name} to ${nextName}`,
    nextHidden !== !!row.is_hidden && (nextHidden ? `hid ${nextName}` : `showed ${nextName}`),
  ].filter(Boolean) as string[];
  if (!what.length) return c.json({ ok: true });
  await db.batch([
    db.prepare(`UPDATE ${d.table} SET name = ?, is_hidden = ? WHERE id = ?`).bind(nextName, nextHidden ? 1 : 0, id),
    auditStmt(db, { userId: c.get("user").id, action: "list_change", entity: l, entityId: row.slug, summary: `${d.noun[0].toUpperCase()}${d.noun.slice(1)}: ${what.join(", ")}` }),
    bumpVersionStmt(db, "data_version"),
  ]);
  return c.json({ ok: true });
});

/** New order for a list (or, for features, one group). Ids not given keep their place after these. */
listsApi.put("/:list/order", async (c) => {
  const l = listOf(c.req.param("list"));
  if (!l || !LISTS[l].ordered) return c.json({ error: "not_found" }, 404);
  const d = LISTS[l];
  const { ids } = await parseBody(c, orderSchema);
  if (new Set(ids).size !== ids.length) return c.json({ error: "invalid", message: "Each item can appear once" }, 400);
  const db = c.env.DB;
  const found = await db.prepare(`SELECT count(*) AS n FROM ${d.table} WHERE id IN (SELECT value FROM json_each(?))${kindSql(l, "AND")}`).bind(JSON.stringify(ids)).first<{ n: number }>();
  if (found?.n !== ids.length) return c.json({ error: "invalid", message: "Some items no longer exist. Reload and try again." }, 400);
  await db.batch([
    ...ids.map((id, i) => db.prepare(`UPDATE ${d.table} SET sort_order = ? WHERE id = ?`).bind((i + 1) * 10, id)),
    auditStmt(db, { userId: c.get("user").id, action: "list_order", entity: l, summary: `Reordered ${d.noun}s` }),
    bumpVersionStmt(db, "data_version"),
  ]);
  return c.json({ ok: true });
});
