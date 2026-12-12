/** URL for a stored image key. Local previews (blob: URLs) pass straight through. */
export function imgSrc(key: string): string {
  return /^(blob:|data:|https?:|\/)/.test(key) ? key : `/img/${key}`;
}

/** srcset for a photo: the 480px thumbnail, the 960px copy (when there is one) and the full photo. */
export function photoSrcSet(p: { thumb: string; medium?: string | null; full: string; width: number; height?: number }): string {
  const medium = p.medium && p.width > 960 ? `${imgSrc(p.medium)} 960w, ` : "";
  return `${imgSrc(p.thumb)} 480w, ${medium}${imgSrc(p.full)} ${p.width}w`;
}
