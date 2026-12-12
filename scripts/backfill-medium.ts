// Adds the 960px phone copy (migration 0005) to advert photos stored before it
// existed. Reads each full photo from R2, resizes it with the same settings
// the dashboard uses in the browser, stores it beside the others and records
// it. Safe to run more than once: photos that have one are skipped.
//
// Uses wrangler's getPlatformProxy, so it works on the local data
// (.wrangler/state/v3), like the seed script. Run: npm run backfill:medium
import { getPlatformProxy } from "wrangler";
import sharp from "sharp";

const { env, dispose } = await getPlatformProxy<Env>({ persist: true });
try {
  const { results } = await env.DB.prepare("SELECT id, key_full, width FROM listing_photos WHERE key_medium IS NULL ORDER BY id").all<{
    id: number;
    key_full: string;
    width: number;
  }>();
  let done = 0;
  let missing = 0;
  for (const p of results) {
    const obj = await env.BUCKET.get(p.key_full);
    if (!obj) {
      missing++;
      continue;
    }
    const medium = await sharp(Buffer.from(await obj.arrayBuffer()))
      .resize({ width: 960, height: 960, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    const key = p.key_full.replace(/-full\.\w+$/, "-medium.webp");
    await env.BUCKET.put(key, medium, { httpMetadata: { contentType: "image/webp" } });
    await env.DB.prepare("UPDATE listing_photos SET key_medium = ? WHERE id = ?").bind(key, p.id).run();
    done++;
  }
  // The photos' URLs changed in the API answers, so let cached pages rebuild.
  if (done) await env.DB.prepare("UPDATE app_meta SET value = value + 1 WHERE key = 'data_version'").run();
  console.log(`Added the phone size to ${done} photo(s).${missing ? ` ${missing} had no file in storage and were skipped.` : ""}`);
} finally {
  await dispose();
}
