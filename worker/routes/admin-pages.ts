// Content pages at /p/:slug (Owner, brief 7.2): list, read, create, edit,
// delete. Bodies are Markdown, rendered on the public site by a renderer that
// builds elements (never HTML strings). Every change is audited and bumps
// settings_version so cached pages refresh.
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { requirePermission } from "../lib/auth";
import { auditStmt, bumpVersionStmt, now } from "../lib/db";
import { parseBody } from "../lib/validate";

export const pagesApi = new Hono<AppEnv>();
pagesApi.use("*", requirePermission("settings.manage"));

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slugSchema = z.string().trim().min(1, "Add a web address").max(60).regex(SLUG, "Use lower-case letters, numbers and dashes");

const pageSchema = z.object({
  title: z.string().trim().min(1, "Add a title").max(120),
  body: z.string().max(20000, "Keep the page under 20,000 characters"),
  meta_title: z.string().trim().max(70, "Keep it under 70 characters").default(""),
  meta_description: z.string().trim().max(160, "Keep it under 160 characters").default(""),
  is_published: z.boolean(),
});
const createSchema = pageSchema.extend({ slug: slugSchema });

type PageRow = { slug: string; title: string; body: string; meta_title: string | null; meta_description: string | null; is_published: number; updated_at: number };

const slugOf = (raw: string) => {
  const r = slugSchema.safeParse(raw);
  return r.success ? r.data : null;
};

pagesApi.get("/", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT slug, title, is_published, updated_at FROM pages ORDER BY title").all();
  return c.json({ items: results });
});

pagesApi.get("/:slug", async (c) => {
  const slug = slugOf(c.req.param("slug"));
  if (!slug) return c.json({ error: "not_found" }, 404);
  const row = await c.env.DB.prepare("SELECT * FROM pages WHERE slug = ?").bind(slug).first<PageRow>();
  if (!row) return c.json({ error: "not_found" }, 404);
  return c.json({ item: { ...row, meta_title: row.meta_title ?? "", meta_description: row.meta_description ?? "", is_published: !!row.is_published } });
});

pagesApi.post("/", async (c) => {
  const v = await parseBody(c, createSchema);
  const db = c.env.DB;
  const exists = await db.prepare("SELECT 1 FROM pages WHERE slug = ?").bind(v.slug).first();
  if (exists) return c.json({ error: "invalid", message: "A page already uses that address", fields: { slug: "A page already uses that address" } }, 409);
  const me = c.get("user").id;
  await db.batch([
    db
      .prepare("INSERT INTO pages (slug, title, body, meta_title, meta_description, is_published, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(v.slug, v.title, v.body, v.meta_title || null, v.meta_description || null, v.is_published ? 1 : 0, now(), me),
    bumpVersionStmt(db, "settings_version"),
    auditStmt(db, { userId: me, action: "page_create", entity: "page", entityId: v.slug, summary: `Added page /p/${v.slug}` }),
  ]);
  return c.json({ slug: v.slug }, 201);
});

pagesApi.put("/:slug", async (c) => {
  const slug = slugOf(c.req.param("slug"));
  if (!slug) return c.json({ error: "not_found" }, 404);
  const v = await parseBody(c, pageSchema);
  const db = c.env.DB;
  const me = c.get("user").id;
  const before = await db.prepare("SELECT * FROM pages WHERE slug = ?").bind(slug).first<PageRow>();
  if (!before) return c.json({ error: "not_found" }, 404);
  const changed = [
    before.title !== v.title && "title",
    before.body !== v.body && "text",
    (before.meta_title ?? "") !== v.meta_title && "search title",
    (before.meta_description ?? "") !== v.meta_description && "search description",
    !!before.is_published !== v.is_published && (v.is_published ? "published" : "unpublished"),
  ].filter(Boolean) as string[];
  if (!changed.length) return c.json({ changed });
  await db.batch([
    db
      .prepare("UPDATE pages SET title = ?, body = ?, meta_title = ?, meta_description = ?, is_published = ?, updated_at = ?, updated_by = ? WHERE slug = ?")
      .bind(v.title, v.body, v.meta_title || null, v.meta_description || null, v.is_published ? 1 : 0, now(), me, slug),
    bumpVersionStmt(db, "settings_version"),
    auditStmt(db, { userId: me, action: "page_change", entity: "page", entityId: slug, summary: `Page /p/${slug}: ${changed.join(", ")}` }),
  ]);
  return c.json({ changed });
});

pagesApi.delete("/:slug", async (c) => {
  const slug = slugOf(c.req.param("slug"));
  if (!slug) return c.json({ error: "not_found" }, 404);
  const db = c.env.DB;
  const [del] = await db.batch([
    db.prepare("DELETE FROM pages WHERE slug = ?").bind(slug),
    auditStmt(db, { userId: c.get("user").id, action: "page_delete", entity: "page", entityId: slug, summary: `Deleted page /p/${slug}` }, { onlyIfChanged: true }),
    bumpVersionStmt(db, "settings_version"),
  ]);
  if (!del.meta.changes) return c.json({ error: "not_found" }, 404);
  return c.json({ ok: true });
});
