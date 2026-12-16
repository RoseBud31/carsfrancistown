// The AI chat key the Owner adds in the dashboard (Site settings, AI chat).
//
// The key is encrypted with AES-GCM under the Worker secret DATA_KEY before it
// is written to D1, so database exports and backups never hold it in the
// clear. It is decrypted only in the Worker, to call the provider, and is
// never sent to a browser: the dashboard sees the provider, the model and the
// last four characters.
//
// A key saved in the dashboard wins over the AI_API_KEY Worker secret, which
// stays as a fallback for developers.
import { AI_PROVIDERS, type AiKeyInfo, type AiProvider } from "../../src/shared/ai-providers";

const NAME = "ai_key";

export interface AiConfig {
  baseUrl: string;
  model: string;
  key: string;
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

async function dataKey(env: Pick<Env, "DATA_KEY">): Promise<CryptoKey> {
  const raw = env.DATA_KEY ? unb64(env.DATA_KEY) : null;
  if (!raw || raw.length !== 32) throw new Error("DATA_KEY must be 32 random bytes, base64");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** True when DATA_KEY is set and usable, so the dashboard can store a key. */
export async function canStoreKeys(env: Pick<Env, "DATA_KEY">): Promise<boolean> {
  try {
    await dataKey(env);
    return true;
  } catch {
    return false;
  }
}

/** base64(iv ‖ ciphertext). The row name is bound in as extra data, so a value can't be moved to another row. */
export async function encryptSecret(env: Pick<Env, "DATA_KEY">, plain: string, name = NAME): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(name) }, await dataKey(env), new TextEncoder().encode(plain)),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64(out);
}

export async function decryptSecret(env: Pick<Env, "DATA_KEY">, stored: string, name = NAME): Promise<string> {
  const all = unb64(stored);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: all.slice(0, 12), additionalData: new TextEncoder().encode(name) },
    await dataKey(env),
    all.slice(12),
  );
  return new TextDecoder().decode(plain);
}

type Row = { value: string; last4: string; meta: string; updated_at: number; updated_by: string | null };

function parseMeta(meta: string): { provider: AiProvider; model: string } {
  try {
    const m = JSON.parse(meta) as { provider?: string; model?: string };
    const provider: AiProvider = m.provider && m.provider in AI_PROVIDERS ? (m.provider as AiProvider) : "groq";
    return { provider, model: typeof m.model === "string" && m.model ? m.model : AI_PROVIDERS[provider].model };
  } catch {
    return { provider: "groq", model: AI_PROVIDERS.groq.model };
  }
}

/** The saved key's details for the dashboard, or null. Never the key. */
export async function aiKeyInfo(db: D1Database): Promise<AiKeyInfo | null> {
  const r = await db
    .prepare(
      `SELECT s.last4, s.meta, s.updated_at, COALESCE(NULLIF(u.name, ''), u.email) AS updated_by
         FROM app_secrets s LEFT JOIN users u ON u.id = s.updated_by WHERE s.name = ?`,
    )
    .bind(NAME)
    .first<Omit<Row, "value">>();
  return r ? { ...parseMeta(r.meta), last4: r.last4, updated_at: r.updated_at, updated_by: r.updated_by } : null;
}

/** Statement that saves (or replaces) the key. */
export async function saveKeyStmt(db: D1Database, env: Pick<Env, "DATA_KEY">, v: { provider: AiProvider; model: string; key: string; userId: number; at: number }) {
  return db
    .prepare(
      `INSERT INTO app_secrets (name, value, last4, meta, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (name) DO UPDATE SET value = excluded.value, last4 = excluded.last4, meta = excluded.meta,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
    .bind(NAME, await encryptSecret(env, v.key), v.key.slice(-4), JSON.stringify({ provider: v.provider, model: v.model }), v.at, v.userId);
}

export function setModelStmt(db: D1Database, v: { provider: AiProvider; model: string; userId: number; at: number }) {
  return db
    .prepare("UPDATE app_secrets SET meta = ?, updated_at = ?, updated_by = ? WHERE name = ?")
    .bind(JSON.stringify({ provider: v.provider, model: v.model }), v.at, v.userId, NAME);
}

export function removeKeyStmt(db: D1Database) {
  return db.prepare("DELETE FROM app_secrets WHERE name = ?").bind(NAME);
}

/** Whether the chat has a key: one saved in the dashboard or the AI_API_KEY secret. Cheap: one small read. */
export async function hasAiKey(env: Pick<Env, "AI_API_KEY">, db: D1Database): Promise<boolean> {
  if (env.AI_API_KEY) return true;
  return Boolean(await db.prepare("SELECT 1 FROM app_secrets WHERE name = ?").bind(NAME).first());
}

/** Provider, model and key for a chat request: the dashboard's key first, then the Worker secret. */
export async function aiConfig(env: Pick<Env, "AI_API_KEY" | "AI_BASE_URL" | "AI_MODEL" | "DATA_KEY">, db: D1Database): Promise<AiConfig | null> {
  const r = await db.prepare("SELECT value, meta FROM app_secrets WHERE name = ?").bind(NAME).first<Pick<Row, "value" | "meta">>();
  if (r) {
    try {
      const { provider, model } = parseMeta(r.meta);
      return { baseUrl: AI_PROVIDERS[provider].baseUrl, model, key: await decryptSecret(env, r.value) };
    } catch (e) {
      // DATA_KEY changed or missing: the saved key can't be read. Fall back to the secret, if any.
      console.error("chat: the saved AI key can't be decrypted", e instanceof Error ? e.message : e);
    }
  }
  return env.AI_API_KEY ? { baseUrl: env.AI_BASE_URL, model: env.AI_MODEL, key: env.AI_API_KEY } : null;
}

export type KeyCheck = { ok: true; models: string[] } | { ok: false; reason: "refused" | "unreachable" | "model"; models?: string[] };

/**
 * Asks the provider which models the key can use (GET /models), so a typo or
 * revoked key is caught when the Owner saves it, not by a visitor later.
 */
export async function checkKey(provider: AiProvider, key: string, model: string): Promise<KeyCheck> {
  let res: Response;
  try {
    res = await fetch(`${AI_PROVIDERS[provider].baseUrl}/models`, {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, reason: "unreachable" };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, reason: "refused" };
  if (!res.ok) return { ok: false, reason: "unreachable" };
  const body = (await res.json().catch(() => null)) as { data?: { id?: unknown }[] } | null;
  const models = (body?.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === "string").sort();
  if (models.length && !models.includes(model)) return { ok: false, reason: "model", models };
  return { ok: true, models };
}
