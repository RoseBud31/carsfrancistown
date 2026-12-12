// R2 helpers for advert photos.

/** Every stored file of a photo: full, thumbnail and (since migration 0005) the middle size. */
export function photoKeys(p: { key_full: string; key_thumb: string; key_medium?: string | null }): string[] {
  return [p.key_full, p.key_thumb, ...(p.key_medium ? [p.key_medium] : [])];
}

/**
 * Delete objects, 1000 keys per call (the R2 limit). Missing keys are fine.
 * With the site's origin, also drops them from this location's edge cache so a
 * removed photo stops being served at once (/img responses are cached for a year).
 */
export async function deleteKeys(bucket: R2Bucket, keys: string[], origin?: string): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    if (chunk.length) await bucket.delete(chunk);
  }
  if (origin && keys.length) {
    await Promise.all(keys.filter((k) => k.startsWith("listings/")).map((k) => caches.default.delete(new Request(`${origin}/img/${k}`))));
  }
}

/** Copy an object to a new key (R2 has no server-side copy in the binding). */
export async function copyObject(bucket: R2Bucket, from: string, to: string): Promise<boolean> {
  const obj = await bucket.get(from);
  if (!obj) return false;
  await bucket.put(to, await obj.arrayBuffer(), { httpMetadata: obj.httpMetadata });
  return true;
}

/**
 * Permanently delete adverts: R2 photos first, then the rows (photos and
 * features cascade). Used when a dealer is deleted with their adverts, and by
 * the purge job in Phase 4.
 */
export async function purgeListings(db: D1Database, bucket: R2Bucket, listingIds: number[], origin?: string): Promise<void> {
  for (let i = 0; i < listingIds.length; i += 50) {
    const ids = listingIds.slice(i, i + 50);
    const marks = ids.map(() => "?").join(",");
    const { results } = await db
      .prepare(`SELECT key_full, key_thumb, key_medium FROM listing_photos WHERE listing_id IN (${marks})`)
      .bind(...ids)
      .all<{ key_full: string; key_thumb: string; key_medium: string | null }>();
    await deleteKeys(bucket, results.flatMap(photoKeys), origin);
    await db.prepare(`DELETE FROM listings WHERE id IN (${marks})`).bind(...ids).run();
  }
}
