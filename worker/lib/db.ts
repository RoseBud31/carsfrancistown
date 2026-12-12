// Small D1 helpers. All queries elsewhere use prepared statements with bound
// parameters; never build SQL from user input.
import { stockNumber } from "../../src/shared/format";

export const now = () => Date.now();

export async function getMeta(db: D1Database, key: "settings_version" | "data_version"): Promise<number> {
  const row = await db.prepare("SELECT value FROM app_meta WHERE key = ?").bind(key).first<{ value: number }>();
  return row?.value ?? 1;
}

/** Statement that bumps a cache version. Include it in the same batch as the write. */
export function bumpVersionStmt(db: D1Database, key: "settings_version" | "data_version"): D1PreparedStatement {
  return db.prepare("UPDATE app_meta SET value = value + 1 WHERE key = ?").bind(key);
}

/** Atomically reserve the next stock number (CF-00001, CF-00002, ...). Never reused. */
export async function nextStockNumber(db: D1Database): Promise<string> {
  const row = await db
    .prepare("UPDATE app_meta SET value = value + 1 WHERE key = 'stock_counter' RETURNING value")
    .first<{ value: number }>();
  if (!row) throw new Error("stock_counter missing from app_meta");
  return stockNumber(row.value);
}

/**
 * Audit log entry. With onlyIfChanged, the row is written only when the
 * statement just before it in the same batch changed a row, so a guarded
 * UPDATE or DELETE that matched nothing leaves no false entry.
 */
export function auditStmt(
  db: D1Database,
  entry: { userId: number | null; action: string; entity: string; entityId?: string | number | null; summary?: string },
  opts: { onlyIfChanged?: boolean } = {},
): D1PreparedStatement {
  const sql = opts.onlyIfChanged
    ? "INSERT INTO audit_log (user_id, action, entity, entity_id, summary, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0"
    : "INSERT INTO audit_log (user_id, action, entity, entity_id, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)";
  return db
    .prepare(sql)
    .bind(entry.userId, entry.action, entry.entity, entry.entityId == null ? null : String(entry.entityId), entry.summary ?? null, now());
}
