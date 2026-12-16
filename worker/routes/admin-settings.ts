// Site settings (Owner, brief 7): read all sections, save one section, reset
// one to its defaults, and upload site images (logo, icons, hero, share image).
// Every save is validated, bumps settings_version and is written to the audit log.
import { Hono } from "hono";
import type { AppEnv } from "../types";
import { requirePermission } from "../lib/auth";
import { auditStmt, bumpVersionStmt, now } from "../lib/db";
import { imageInfo } from "../lib/image-info";
import { deleteKeys } from "../lib/r2";
import { parseBody } from "../lib/validate";
import { changedFields, loadSettings, referencedAssets, storedValue } from "../lib/site-settings";
import { SECTION_LABELS, SECTION_SCHEMAS } from "../../src/shared/settings-schema";
import { aiKeyStatus } from "./admin-ai-key";
import { SETTINGS_DEFAULTS, SETTINGS_SECTIONS, type SettingsSection, type SiteSettings } from "../../src/shared/settings-defaults";

export const settingsApi = new Hono<AppEnv>();

settingsApi.use("*", requirePermission("settings.manage"));

const sectionOf = (v: string): SettingsSection | null => ((SETTINGS_SECTIONS as readonly string[]).includes(v) ? (v as SettingsSection) : null);

settingsApi.get("/", async (c) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Gaborone" }).format(Date.now());
  const [{ settings, version }, usage, keyStatus] = await Promise.all([
    loadSettings(c.env.DB),
    c.env.DB.prepare("SELECT messages FROM chat_usage WHERE day = ?").bind(today).first<{ messages: number }>(),
    aiKeyStatus(c.env, c.env.DB),
  ]);
  // ready: an AI key is set (dashboard or Worker secret), so the chat can actually show when switched on.
  const chat = { ready: Boolean(keyStatus.key) || keyStatus.envKey, today: usage?.messages ?? 0, ...keyStatus };
  return c.json({ values: settings, defaults: SETTINGS_DEFAULTS, version, chat });
});

/** Deletes site images that no section points at any more. */
async function dropUnused(c: { env: Env }, before: SiteSettings, after: SiteSettings) {
  const keep = referencedAssets(after);
  const gone = [...referencedAssets(before)].filter((k) => !keep.has(k));
  if (gone.length) await deleteKeys(c.env.BUCKET, gone);
}

settingsApi.put("/:section", async (c) => {
  const section = sectionOf(c.req.param("section"));
  if (!section) return c.json({ error: "not_found" }, 404);
  const value = await parseBody(c, SECTION_SCHEMAS[section]);
  const db = c.env.DB;
  const { settings: before } = await loadSettings(db);
  const fields = changedFields(before[section], value);
  if (!fields.length) return c.json({ value, changed: [] });

  await db.batch([
    db
      .prepare(
        `INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
      )
      .bind(section, storedValue(section, value), now(), c.get("user").id),
    bumpVersionStmt(db, "settings_version"),
    auditStmt(db, {
      userId: c.get("user").id,
      action: "settings_change",
      entity: "settings",
      entityId: section,
      summary: `${SECTION_LABELS[section]}: changed ${fields.slice(0, 8).join(", ")}${fields.length > 8 ? ` and ${fields.length - 8} more` : ""}`,
    }),
  ]);
  await dropUnused(c, before, { ...before, [section]: value });
  return c.json({ value, changed: fields });
});

/** Reset to default (brief 7.6). */
settingsApi.delete("/:section", async (c) => {
  const section = sectionOf(c.req.param("section"));
  if (!section) return c.json({ error: "not_found" }, 404);
  const db = c.env.DB;
  const { settings: before } = await loadSettings(db);
  await db.batch([
    db.prepare("DELETE FROM settings WHERE key = ?").bind(section),
    bumpVersionStmt(db, "settings_version"),
    auditStmt(db, { userId: c.get("user").id, action: "settings_change", entity: "settings", entityId: section, summary: `${SECTION_LABELS[section]}: reset to default` }),
  ]);
  await dropUnused(c, before, { ...before, [section]: SETTINGS_DEFAULTS[section] });
  return c.json({ value: SETTINGS_DEFAULTS[section] });
});

// ---------------------------------------------------------------------------
// Site images. The file is checked from its bytes, never its name or the
// browser's content type. SVG is accepted for logos only, and only if it has
// no script, event handlers, external references or embedded documents; it is
// also served with a sandboxing CSP (routes/images.ts).

const KINDS = {
  logo: { types: ["png", "svg", "webp", "jpg"], maxBytes: 1024 * 1024, maxEdge: 4000 },
  logoMobile: { types: ["png", "svg", "webp", "jpg"], maxBytes: 1024 * 1024, maxEdge: 4000 },
  icon32: { types: ["png"], maxBytes: 64 * 1024, maxEdge: 32 },
  icon180: { types: ["png"], maxBytes: 256 * 1024, maxEdge: 180 },
  icon192: { types: ["png"], maxBytes: 256 * 1024, maxEdge: 192 },
  icon512: { types: ["png"], maxBytes: 1024 * 1024, maxEdge: 512 },
  hero: { types: ["webp", "jpg", "png"], maxBytes: 3 * 1024 * 1024, maxEdge: 2400 },
  og: { types: ["webp", "jpg", "png"], maxBytes: 3 * 1024 * 1024, maxEdge: 2400 },
} as const;
type Kind = keyof typeof KINDS;

const CONTENT_TYPES = { png: "image/png", svg: "image/svg+xml", webp: "image/webp", jpg: "image/jpeg" } as const;

/** Width and height from a PNG's IHDR chunk, or null if it isn't a PNG. */
export function pngInfo(b: Uint8Array): { width: number; height: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || sig.some((v, i) => b[i] !== v)) return null;
  if (String.fromCharCode(...b.subarray(12, 16)) !== "IHDR") return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: dv.getUint32(16), height: dv.getUint32(20) };
}

/** True for a plain SVG drawing with nothing active in it. */
export function safeSvg(text: string): boolean {
  const head = text.replace(/^﻿/, "").trimStart();
  if (!/^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return false;
  const banned = [
    /<script/i, /<foreignObject/i, /<iframe/i, /<embed/i, /<object/i, /<!ENTITY/i, /<!DOCTYPE/i,
    /\son[a-z]+\s*=/i, /javascript:/i, /(?:xlink:)?href\s*=\s*["']\s*(?!#)/i, /url\(\s*["']?\s*(?!#)/i, /@import/i,
  ];
  return !banned.some((re) => re.test(text));
}

function sniff(bytes: Uint8Array): { ext: keyof typeof CONTENT_TYPES; width: number; height: number } | null {
  const png = pngInfo(bytes);
  if (png) return { ext: "png", ...png };
  const img = imageInfo(bytes);
  if (img) return { ext: img.ext, width: img.width, height: img.height };
  const text = new TextDecoder("utf-8").decode(bytes);
  if (safeSvg(text)) return { ext: "svg", width: 0, height: 0 };
  return null;
}

settingsApi.post("/assets", async (c) => {
  if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
    return c.json({ error: "bad_upload", message: "Send the image as a file upload." }, 415);
  }
  if (Number(c.req.header("content-length") ?? 0) > 3.2 * 1024 * 1024) {
    return c.json({ error: "bad_upload", message: "The image is too big (over 3 MB)." }, 413);
  }
  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return c.json({ error: "bad_upload", message: "The upload didn't arrive in one piece. Try again." }, 400);
  }
  const kindRaw = form.get("kind");
  const file = form.get("file") as File | string | null;
  if (typeof kindRaw !== "string" || !(kindRaw in KINDS)) return c.json({ error: "bad_upload", message: "Unknown image slot." }, 400);
  const kind = kindRaw as Kind;
  const rule = KINDS[kind];
  if (!file || typeof file === "string") return c.json({ error: "bad_upload", message: "The image is missing." }, 400);
  if (file.size > rule.maxBytes) {
    return c.json({ error: "bad_upload", message: `The image is too big (over ${Math.round(rule.maxBytes / 1024)} KB).` }, 413);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = sniff(bytes);
  if (!info || !(rule.types as readonly string[]).includes(info.ext)) {
    const names = rule.types.map((t) => t.toUpperCase()).join(", ");
    return c.json({ error: "bad_upload", message: `Use a ${names} image.` }, 415);
  }
  if (Math.max(info.width, info.height) > rule.maxEdge) {
    return c.json({ error: "bad_upload", message: `The image is too large (over ${rule.maxEdge} px).` }, 400);
  }
  const key = `site/${kind.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}-${crypto.randomUUID()}.${info.ext}`;
  await c.env.BUCKET.put(key, bytes, { httpMetadata: { contentType: CONTENT_TYPES[info.ext] } });
  return c.json({ key, width: info.width, height: info.height }, 201);
});

/**
 * Site images uploaded but never saved into settings (the Owner left the
 * screen). Run by the nightly job; anything older than a day and unused goes.
 */
export async function cleanSiteAssets(env: Env, at: number): Promise<number> {
  const { settings } = await loadSettings(env.DB);
  const keep = referencedAssets(settings);
  const stale: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ prefix: "site/", cursor });
    for (const o of page.objects) if (!keep.has(o.key) && o.uploaded.getTime() < at - 24 * 60 * 60 * 1000) stale.push(o.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  await deleteKeys(env.BUCKET, stale);
  return stale.length;
}
