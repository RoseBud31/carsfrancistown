// Photo sizes: uploads carry the 1600px photo, the 960px phone copy and the
// 480px thumbnail; all three are checked, stored and deleted together.
import { beforeEach, describe, expect, it } from "vitest";
import { adminApi } from "./admin";
import { cleanStaleUploads } from "./admin-uploads";
import { fakeD1, fakeR2 } from "../test/fake-env";
import { purgeListings } from "../lib/r2";
import { photoSrcSet } from "../../src/shared/img";

let env: { DB: ReturnType<typeof fakeD1>; BUCKET: ReturnType<typeof fakeR2>; ENVIRONMENT: string; OWNER_EMAIL: string; DEV_AUTH_EMAIL: string };
const tasks: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => void tasks.push(p), passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;

beforeEach(() => {
  env = { DB: fakeD1(), BUCKET: fakeR2(), ENVIRONMENT: "development", OWNER_EMAIL: "owner@example.com", DEV_AUTH_EMAIL: "owner@example.com" };
  env.DB.sqlite.exec("INSERT INTO users (email, name, role, is_active, created_at) VALUES ('owner@example.com', 'O', 'owner', 1, 0)");
});

/** The header of a WebP (VP8X) image of the given size: enough for the server's checks. */
function webp(width: number, height: number): Blob {
  const b = new Uint8Array(40);
  b.set([...new TextEncoder().encode("RIFF"), 32, 0, 0, 0, ...new TextEncoder().encode("WEBPVP8X"), 10, 0, 0, 0]);
  const w = width - 1;
  const h = height - 1;
  b.set([w & 255, (w >> 8) & 255, (w >> 16) & 255, h & 255, (h >> 8) & 255, (h >> 16) & 255], 24);
  return new Blob([b]);
}

function upload(files: Partial<Record<"full" | "medium" | "thumb", Blob>>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(files)) form.append(k, v, `${k}.webp`);
  return adminApi.request("http://localhost/uploads", { method: "POST", headers: { origin: "http://localhost" }, body: form }, env, ctx);
}
const all = { full: webp(1600, 1200), medium: webp(960, 720), thumb: webp(480, 360) };

describe("photo uploads", () => {
  it("stores the full photo, the phone copy and the thumbnail", async () => {
    const r = await upload(all);
    expect(r.status).toBe(201);
    const { id } = (await r.json()) as { id: string };
    expect(env.BUCKET.keys().sort()).toEqual([`uploads/${id}-full.webp`, `uploads/${id}-medium.webp`, `uploads/${id}-thumb.webp`]);
    const row = env.DB.sqlite.prepare("SELECT key_medium FROM uploads WHERE id = ?").get(id) as { key_medium: string };
    expect(row.key_medium).toBe(`uploads/${id}-medium.webp`);
  });

  it("refuses an upload without the phone copy, or with one that's too large", async () => {
    expect((await upload({ full: all.full, thumb: all.thumb })).status).toBe(400);
    expect((await upload({ ...all, medium: webp(2000, 1500) })).status).toBe(400);
    expect((await upload({ ...all, medium: new Blob(["not an image"]) })).status).toBe(415);
    expect(env.BUCKET.keys()).toEqual([]);
  });

  it("deletes all three when an unsaved photo is removed", async () => {
    const { id } = (await (await upload(all)).json()) as { id: string };
    const r = await adminApi.request(`http://localhost/uploads/${id}`, { method: "DELETE", headers: { origin: "http://localhost" } }, env, ctx);
    expect(r.status).toBe(204);
    await Promise.all(tasks);
    expect(env.BUCKET.keys()).toEqual([]);
  });

  it("the nightly clean-up removes the phone copy of abandoned uploads", async () => {
    await upload(all);
    env.DB.sqlite.exec("UPDATE uploads SET created_at = 0");
    expect(await cleanStaleUploads(env as unknown as Env, 2 * 24 * 60 * 60 * 1000)).toBe(1);
    expect(env.BUCKET.keys()).toEqual([]);
  });

  it("purging an advert deletes every size, including photos from before the phone copy existed", async () => {
    env.DB.sqlite.exec(`
      INSERT INTO dealers (id, slug, name, type, phone_1, created_at, updated_at) VALUES (1, 'd', 'D', 'car_dealer', '+26771234567', 0, 0);
      INSERT INTO listings (id, stock_number, type, dealer_id, title, status, published_at, last_listed_at, expires_at, created_at, updated_at)
        VALUES (7, 'CF-00007', 'vehicle_sale', 1, 'Car', 'expired', 0, 0, 0, 0, 0);
      INSERT INTO listing_photos (listing_id, key_full, key_thumb, key_medium, width, height) VALUES
        (7, 'listings/7/a-full.webp', 'listings/7/a-thumb.webp', 'listings/7/a-medium.webp', 1600, 1200),
        (7, 'listings/7/b-full.webp', 'listings/7/b-thumb.webp', NULL, 1600, 1200);
    `);
    for (const k of ["a-full", "a-thumb", "a-medium", "b-full", "b-thumb"]) await env.BUCKET.put(`listings/7/${k}.webp`, "x");
    (globalThis as { caches?: unknown }).caches = { default: { delete: async () => true } };
    await purgeListings(env.DB, env.BUCKET, [7]);
    delete (globalThis as { caches?: unknown }).caches;
    expect(env.BUCKET.keys()).toEqual([]);
  });
});

describe("srcset", () => {
  it("offers the phone copy between the thumbnail and the full photo", () => {
    expect(photoSrcSet({ thumb: "t.webp", medium: "m.webp", full: "f.webp", width: 1600 })).toBe("/img/t.webp 480w, /img/m.webp 960w, /img/f.webp 1600w");
  });
  it("skips it for older photos and for photos no wider than 960px", () => {
    expect(photoSrcSet({ thumb: "t.webp", medium: null, full: "f.webp", width: 1600 })).toBe("/img/t.webp 480w, /img/f.webp 1600w");
    expect(photoSrcSet({ thumb: "t.webp", medium: "m.webp", full: "f.webp", width: 900 })).toBe("/img/t.webp 480w, /img/f.webp 900w");
  });
});
