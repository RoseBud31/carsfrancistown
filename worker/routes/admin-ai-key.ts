// The AI chat key (Owner only): Site settings, AI chat. The Owner pastes a
// Groq or OpenAI key; the Worker checks it with the provider, encrypts it and
// stores it. Responses carry the provider, model and last four characters,
// never the key. Every change is in the audit log, without the key.
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { requirePermission } from "../lib/auth";
import { auditStmt, bumpVersionStmt, now } from "../lib/db";
import { parseBody } from "../lib/validate";
import { aiConfig, aiKeyInfo, canStoreKeys, checkKey, removeKeyStmt, saveKeyStmt, setModelStmt, type KeyCheck } from "../lib/ai-key";
import { AI_PROVIDERS, AI_PROVIDER_IDS, type AiProvider } from "../../src/shared/ai-providers";

export const aiKeyApi = new Hono<AppEnv>();
aiKeyApi.use("*", requirePermission("settings.manage"));

const provider = z.enum(AI_PROVIDER_IDS as [AiProvider, ...AiProvider[]]);
const model = z
  .string()
  .trim()
  .max(100, "Keep the model name under 100 characters")
  .regex(/^[\w.:/-]*$/, "Use the model name exactly as the provider writes it");
const saveSchema = z.object({
  provider,
  key: z
    .string()
    .trim()
    .min(20, "That looks too short for an API key")
    .max(300, "That looks too long for an API key")
    .regex(/^[\x21-\x7e]+$/, "Paste the key only, without spaces"),
  model: model.optional(),
});
const modelSchema = z.object({ model: model.min(1, "Enter a model") });

/** What the dashboard needs to show the key's state. */
export async function aiKeyStatus(env: Env, db: D1Database) {
  return { key: await aiKeyInfo(db), envKey: Boolean(env.AI_API_KEY), canStore: await canStoreKeys(env) };
}

function refusal(check: Exclude<KeyCheck, { ok: true }>, p: AiProvider, m: string) {
  const name = AI_PROVIDERS[p].label;
  const message =
    check.reason === "refused"
      ? `${name} didn't accept this key. Copy it again from ${name} and paste it here.`
      : check.reason === "model"
        ? `This ${name} key can't use the model "${m}". Check the name on ${name}'s models page.`
        : `Couldn't reach ${name} to check the key. Try again in a minute.`;
  const field = check.reason === "model" ? "model" : "key";
  return { error: "invalid", message, fields: { [field]: message } };
}

aiKeyApi.get("/", async (c) => c.json(await aiKeyStatus(c.env, c.env.DB)));

/** Adds or replaces the key, after checking it with the provider. */
aiKeyApi.put("/", async (c) => {
  if (!(await canStoreKeys(c.env))) {
    return c.json({ error: "unavailable", message: "Keys can't be saved yet: the site's DATA_KEY secret isn't set. Ask your developer." }, 503);
  }
  const v = await parseBody(c, saveSchema);
  const m = v.model || AI_PROVIDERS[v.provider].model;
  const check = await checkKey(v.provider, v.key, m);
  if (!check.ok) return c.json(refusal(check, v.provider, m), check.reason === "unreachable" ? 502 : 400);

  const db = c.env.DB;
  const user = c.get("user");
  const replacing = Boolean(await aiKeyInfo(db));
  await db.batch([
    await saveKeyStmt(db, c.env, { provider: v.provider, model: m, key: v.key, userId: user.id, at: now() }),
    bumpVersionStmt(db, "settings_version"),
    auditStmt(db, {
      userId: user.id,
      action: "settings_change",
      entity: "settings",
      entityId: "chat",
      summary: `AI chat: ${replacing ? "replaced" : "added"} the ${AI_PROVIDERS[v.provider].label} key ending ${v.key.slice(-4)} (model ${m})`,
    }),
  ]);
  return c.json(await aiKeyStatus(c.env, db));
});

/** Changes the model, checked with the saved key. */
aiKeyApi.patch("/", async (c) => {
  const db = c.env.DB;
  const info = await aiKeyInfo(db);
  if (!info) return c.json({ error: "not_found", message: "Add a key first" }, 404);
  const { model: m } = await parseBody(c, modelSchema);
  if (m === info.model) return c.json(await aiKeyStatus(c.env, db));
  const cfg = await aiConfig({ ...c.env, AI_API_KEY: "" }, db);
  if (!cfg) return c.json({ error: "unavailable", message: "The saved key can't be read. Add it again." }, 409);
  const check = await checkKey(info.provider, cfg.key, m);
  if (!check.ok) return c.json(refusal(check, info.provider, m), check.reason === "unreachable" ? 502 : 400);
  const user = c.get("user");
  await db.batch([
    setModelStmt(db, { provider: info.provider, model: m, userId: user.id, at: now() }),
    bumpVersionStmt(db, "settings_version"),
    auditStmt(db, { userId: user.id, action: "settings_change", entity: "settings", entityId: "chat", summary: `AI chat: model changed from ${info.model} to ${m}` }),
  ]);
  return c.json(await aiKeyStatus(c.env, db));
});

aiKeyApi.delete("/", async (c) => {
  const db = c.env.DB;
  const info = await aiKeyInfo(db);
  if (!info) return c.json(await aiKeyStatus(c.env, db));
  await db.batch([
    removeKeyStmt(db),
    bumpVersionStmt(db, "settings_version"),
    auditStmt(db, {
      userId: c.get("user").id,
      action: "settings_change",
      entity: "settings",
      entityId: "chat",
      summary: `AI chat: removed the ${AI_PROVIDERS[info.provider].label} key ending ${info.last4}`,
    }),
  ]);
  return c.json(await aiKeyStatus(c.env, db));
});
