// Users management (Owner only, brief 8.5): add staff by email and name, set
// role, deactivate, see last login. Mounted behind requireUser.
import { Hono } from "hono";
import type { AppEnv } from "../types";
import { requirePermission } from "../lib/auth";
import { auditStmt, now } from "../lib/db";
import { idParam, parseBody } from "../lib/validate";
import { checkUserDelete, checkUserUpdate } from "../lib/user-rules";
import { userCreateSchema, userUpdateSchema, type UserListItem } from "../../src/shared/schemas/users";

export const usersApi = new Hono<AppEnv>();

usersApi.use("*", requirePermission("users.manage"));

const COLUMNS = "id, email, name, role, is_active, created_at, last_login_at";

async function activeOwnerCount(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'owner' AND is_active = 1").first<{ n: number }>();
  return row?.n ?? 0;
}

usersApi.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT ${COLUMNS} FROM users ORDER BY is_active DESC, role, lower(name), email`).all<UserListItem>();
  return c.json({ items: results });
});

usersApi.post("/", async (c) => {
  const input = await parseBody(c, userCreateSchema);
  const me = c.get("user");
  const db = c.env.DB;

  const existing = await db.prepare("SELECT id FROM users WHERE email = ?").bind(input.email).first();
  if (existing) return c.json({ error: "exists", message: "That email is already a user. Reactivate them from the list." }, 409);

  const [inserted] = await db.batch([
    db
      .prepare(`INSERT INTO users (email, name, role, is_active, created_at) VALUES (?, ?, ?, 1, ?) RETURNING ${COLUMNS}`)
      .bind(input.email, input.name, input.role, now()),
    auditStmt(db, { userId: me.id, action: "user_create", entity: "user", entityId: input.email, summary: `Added ${input.email} as ${input.role}` }),
  ]);
  const item = (inserted.results as UserListItem[])[0];
  return c.json({ item }, 201);
});

usersApi.patch("/:id", async (c) => {
  const id = idParam(c);
  const change = await parseBody(c, userUpdateSchema);
  const me = c.get("user");
  const db = c.env.DB;

  const target = await db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`).bind(id).first<UserListItem>();
  if (!target) return c.json({ error: "not_found" }, 404);

  const rule = checkUserUpdate(me.id, target, change, await activeOwnerCount(db));
  if (rule) return c.json({ error: rule.code, message: rule.message }, 409);

  const notes: string[] = [];
  if (change.role !== undefined && change.role !== target.role) notes.push(`role ${target.role} to ${change.role}`);
  if (change.is_active !== undefined && change.is_active !== (target.is_active === 1)) notes.push(change.is_active ? "reactivated" : "deactivated");
  if (change.name !== undefined && change.name !== target.name) notes.push("name changed");
  if (!notes.length) return c.json({ item: target });

  // The last-owner guard is re-checked inside the UPDATE, so two owners demoting
  // each other at the same moment can't both succeed.
  const keepsOwner = `NOT (role = 'owner' AND is_active = 1 AND (COALESCE(?2, role) <> 'owner' OR COALESCE(?3, is_active) = 0))
      OR (SELECT COUNT(*) FROM users WHERE role = 'owner' AND is_active = 1) > 1`;
  const [updated] = await db.batch([
    db
      .prepare(
        `UPDATE users SET name = COALESCE(?1, name), role = COALESCE(?2, role), is_active = COALESCE(?3, is_active)
         WHERE id = ?4 AND (${keepsOwner}) RETURNING ${COLUMNS}`,
      )
      .bind(change.name ?? null, change.role ?? null, change.is_active === undefined ? null : change.is_active ? 1 : 0, id),
    auditStmt(db, { userId: me.id, action: "user_update", entity: "user", entityId: target.email, summary: `${target.email}: ${notes.join(", ")}` }, { onlyIfChanged: true }),
  ]);
  const item = (updated.results as UserListItem[])[0];
  if (!item) return c.json({ error: "last_owner", message: "There must always be at least one active owner." }, 409);
  return c.json({ item });
});

usersApi.delete("/:id", async (c) => {
  const id = idParam(c);
  const me = c.get("user");
  const db = c.env.DB;

  const target = await db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`).bind(id).first<UserListItem>();
  if (!target) return c.json({ error: "not_found" }, 404);

  const rule = checkUserDelete(me.id, target, await activeOwnerCount(db));
  if (rule) return c.json({ error: rule.code, message: rule.message }, 409);

  const [deleted] = await db.batch([
    db.prepare("DELETE FROM users WHERE id = ? AND last_login_at IS NULL").bind(id),
    auditStmt(db, { userId: me.id, action: "user_delete", entity: "user", entityId: target.email, summary: `Removed ${target.email}` }, { onlyIfChanged: true }),
  ]);
  if (!deleted.meta.changes) {
    return c.json({ error: "has_signed_in", message: "This person has just signed in. Deactivate them instead." }, 409);
  }
  return c.body(null, 204);
});
