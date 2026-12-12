// Test doubles: D1 on Node's built-in SQLite (with the real migrations) and
// an in-memory R2 bucket. Enough of each API for the lifecycle code.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

type Row = Record<string, unknown>;
interface Result {
  results: Row[];
  meta: { changes: number };
  success: true;
}

/** node:sqlite can't bind numbered parameters (?1), so rewrite them to plain ? with the values in order. */
function expand(sql: string, params: unknown[]): [string, unknown[]] {
  if (!/\?\d/.test(sql)) return [sql, params];
  const out: unknown[] = [];
  const text = sql.replace(/\?(\d+)/g, (_, n) => {
    out.push(params[Number(n) - 1]);
    return "?";
  });
  return [text, out];
}

class Stmt {
  constructor(
    private db: DatabaseSync,
    private sql: string,
    private params: unknown[] = [],
  ) {}
  bind(...params: unknown[]) {
    return new Stmt(this.db, this.sql, params);
  }
  exec(): Result {
    const [sql, params] = expand(this.sql, this.params);
    const rows = this.db.prepare(sql).all(...(params as never[])) as Row[];
    const { c } = this.db.prepare("SELECT changes() AS c").get() as { c: number };
    return { results: rows.map((r) => ({ ...r })), meta: { changes: /^\s*select/i.test(sql) ? 0 : c }, success: true };
  }
  async all() {
    return this.exec();
  }
  async run() {
    return this.exec();
  }
  async first(col?: string) {
    const row = this.exec().results[0] ?? null;
    return col && row ? row[col] : row;
  }
}

export function fakeD1(): D1Database & { sqlite: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const dir = join(import.meta.dirname, "../../migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, f), "utf8"));
  return {
    sqlite: db,
    prepare: (sql: string) => new Stmt(db, sql),
    async batch(stmts: Stmt[]) {
      db.exec("BEGIN");
      try {
        const out = stmts.map((s) => s.exec());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    async exec(sql: string) {
      db.exec(sql);
      return { count: 0, duration: 0 };
    },
  } as unknown as D1Database & { sqlite: DatabaseSync };
}

export function fakeR2(): R2Bucket & { keys(): string[]; age(key: string, at: Date): void } {
  const store = new Map<string, { body: Uint8Array; httpMetadata?: R2HTTPMetadata; uploaded: Date }>();
  return {
    keys: () => [...store.keys()].sort(),
    /** Test helper: pretend an object was uploaded at this time. */
    age: (key: string, at: Date) => void (store.get(key) && (store.get(key)!.uploaded = at)),
    async put(key: string, body: ArrayBuffer | Uint8Array | string, opts?: R2PutOptions) {
      const bytes = typeof body === "string" ? new TextEncoder().encode(body) : new Uint8Array(body as ArrayBuffer);
      store.set(key, { body: bytes, httpMetadata: opts?.httpMetadata as R2HTTPMetadata, uploaded: new Date() });
      return { key } as R2Object;
    },
    async get(key: string) {
      const o = store.get(key);
      if (!o) return null;
      return { key, httpMetadata: o.httpMetadata, arrayBuffer: async () => o.body.buffer.slice(0) } as unknown as R2ObjectBody;
    },
    async delete(keys: string | string[]) {
      for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k);
    },
    async list(opts?: R2ListOptions) {
      const objects = [...store.keys()].filter((k) => !opts?.prefix || k.startsWith(opts.prefix)).map((key) => ({ key, uploaded: store.get(key)!.uploaded }));
      return { objects, truncated: false, delimitedPrefixes: [] } as unknown as R2Objects;
    },
  } as unknown as R2Bucket & { keys(): string[]; age(key: string, at: Date): void };
}
