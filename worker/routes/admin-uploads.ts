// Photo uploads (brief 9). The browser has already fixed the orientation,
// resized to 1600px, made a 960px copy for phones and a 480px thumbnail, and
// stripped EXIF. Here we check
// everything again: role, real file type from the bytes, sizes and dimensions.
// Files land in uploads/ and move to listings/{id}/ when the advert is saved.
import { Hono } from "hono";
import type { AppEnv } from "../types";
import { requirePermission } from "../lib/auth";
import { now } from "../lib/db";
import { imageInfo } from "../lib/image-info";
import { deleteKeys, photoKeys } from "../lib/r2";

export const uploadsApi = new Hono<AppEnv>();

uploadsApi.use("*", requirePermission("adverts.manage"));

const MAX_FULL_BYTES = 5 * 1024 * 1024;
const MAX_THUMB_BYTES = 1024 * 1024;
const MAX_MEDIUM_BYTES = 2 * 1024 * 1024;
const MAX_FULL_EDGE = 2048;
const MAX_MEDIUM_EDGE = 1280;
const MAX_THUMB_EDGE = 640;
/** Photos waiting to be attached to an advert, per person. Enough for a few adverts at once. */
const MAX_PENDING = 60;

const bad = (message: string, status: 400 | 413 | 415 | 429 = 400) => ({ body: { error: "bad_upload", message }, status });

async function readImage(v: File | string | null, maxBytes: number, maxEdge: number) {
  if (!v || typeof v === "string") return { err: bad("The photo is missing.") };
  if (v.size > maxBytes) return { err: bad(`The photo is too big (over ${Math.round(maxBytes / 1024 / 1024)} MB).`, 413) };
  const bytes = new Uint8Array(await v.arrayBuffer());
  const info = imageInfo(bytes);
  if (!info) return { err: bad("Only photos can be uploaded (JPEG or WebP).", 415) };
  if (Math.max(info.width, info.height) > maxEdge) return { err: bad("The photo is larger than expected. Try again.") };
  return { bytes, info };
}

uploadsApi.post("/", async (c) => {
  const me = c.get("user");
  const db = c.env.DB;

  const length = Number(c.req.header("content-length") ?? 0);
  if (length > MAX_FULL_BYTES + MAX_MEDIUM_BYTES + MAX_THUMB_BYTES + 64 * 1024) {
    const e = bad("The photo is too big (over 5 MB).", 413);
    return c.json(e.body, e.status);
  }
  if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
    const e = bad("Send the photo as a file upload.", 415);
    return c.json(e.body, e.status);
  }

  const pending = await db.prepare("SELECT count(*) AS n FROM uploads WHERE user_id = ?").bind(me.id).first<{ n: number }>();
  if ((pending?.n ?? 0) >= MAX_PENDING) {
    const e = bad("Too many photos waiting. Save or cancel the adverts you have open first.", 429);
    return c.json(e.body, e.status);
  }

  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    const e = bad("The upload didn't arrive in one piece. Try again.");
    return c.json(e.body, e.status);
  }
  const full = await readImage(form.get("full"), MAX_FULL_BYTES, MAX_FULL_EDGE);
  if (full.err) return c.json(full.err.body, full.err.status);
  const thumb = await readImage(form.get("thumb"), MAX_THUMB_BYTES, MAX_THUMB_EDGE);
  if (thumb.err) return c.json(thumb.err.body, thumb.err.status);
  const medium = await readImage(form.get("medium"), MAX_MEDIUM_BYTES, MAX_MEDIUM_EDGE);
  if (medium.err) return c.json(medium.err.body, medium.err.status);

  const id = crypto.randomUUID();
  const keyFull = `uploads/${id}-full.${full.info.ext}`;
  const keyThumb = `uploads/${id}-thumb.${thumb.info.ext}`;
  const keyMedium = `uploads/${id}-medium.${medium.info.ext}`;
  await Promise.all([
    c.env.BUCKET.put(keyMedium, medium.bytes, { httpMetadata: { contentType: medium.info.type } }),
    c.env.BUCKET.put(keyFull, full.bytes, { httpMetadata: { contentType: full.info.type } }),
    c.env.BUCKET.put(keyThumb, thumb.bytes, { httpMetadata: { contentType: thumb.info.type } }),
  ]);
  await db
    .prepare("INSERT INTO uploads (id, user_id, key_full, key_thumb, key_medium, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, me.id, keyFull, keyThumb, keyMedium, full.info.width, full.info.height, now())
    .run();
  return c.json({ id, width: full.info.width, height: full.info.height }, 201);
});

/** Remove a photo that was uploaded but not saved with an advert. Only its uploader can. */
uploadsApi.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const me = c.get("user");
  const row = await c.env.DB.prepare("DELETE FROM uploads WHERE id = ? AND user_id = ? RETURNING key_full, key_thumb, key_medium")
    .bind(id, me.id)
    .first<{ key_full: string; key_thumb: string; key_medium: string | null }>();
  if (row) c.executionCtx.waitUntil(deleteKeys(c.env.BUCKET, photoKeys(row)));
  return c.body(null, 204);
});

/** Daily job: delete uploads older than a day that never made it into an advert. */
export async function cleanStaleUploads(env: Env, at: number): Promise<number> {
  const cutoff = at - 24 * 60 * 60 * 1000;
  const { results } = await env.DB.prepare("SELECT id, key_full, key_thumb, key_medium FROM uploads WHERE created_at < ? LIMIT 1000")
    .bind(cutoff)
    .all<{ id: string; key_full: string; key_thumb: string; key_medium: string | null }>();
  if (!results.length) return 0;
  await deleteKeys(env.BUCKET, results.flatMap(photoKeys));
  const ids = results.map((r) => r.id);
  const stmts = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    stmts.push(env.DB.prepare(`DELETE FROM uploads WHERE id IN (${chunk.map(() => "?").join(",")})`).bind(...chunk));
  }
  await env.DB.batch(stmts);
  return results.length;
}
