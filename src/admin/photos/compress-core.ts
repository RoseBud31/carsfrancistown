// The resize and encode steps, shared by the Web Worker (OffscreenCanvas, off
// the main thread so typing never stutters) and the main-thread fallback.

export const FULL_EDGE = 1600;
/** The copy phones download: about a third of the full photo's bytes. */
export const MEDIUM_EDGE = 960;
export const THUMB_W = 480;
export const THUMB_H = 640;
export const TARGET_BYTES = 300 * 1024;

export interface Compressed {
  full: Blob;
  medium: Blob;
  thumb: Blob;
  width: number;
  height: number;
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface Surface {
  make(w: number, h: number): AnyCanvas;
  encode(c: AnyCanvas, type: string, quality: number): Promise<Blob | null>;
}

let webpOk: boolean | null = null;

async function encode(s: Surface, canvas: AnyCanvas, quality: number): Promise<Blob> {
  const type = webpOk === false ? "image/jpeg" : "image/webp";
  const blob = await s.encode(canvas, type, quality);
  if (!blob) throw new Error("encode failed");
  if (type === "image/webp" && blob.type !== "image/webp") {
    // Safari can't encode WebP and quietly returns PNG. Use JPEG from now on.
    webpOk = false;
    return encode(s, canvas, quality);
  }
  if (type === "image/webp") webpOk = true;
  return blob;
}

function draw(s: Surface, src: CanvasImageSource, w: number, h: number): AnyCanvas {
  const canvas = s.make(w, h);
  const ctx = canvas.getContext("2d", { alpha: false }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff"; // canvas pixels, not page colour: transparent photos get white, not black
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src, 0, 0, w, h);
  return canvas;
}

/** Resize to 1600px and encode at or under ~300 KB, then make the 960px copy for phones and the card thumbnail. */
export async function shrink(s: Surface, src: CanvasImageSource, sw: number, sh: number): Promise<Compressed> {
  const scale = Math.min(1, FULL_EDGE / Math.max(sw, sh));
  const width = Math.max(1, Math.round(sw * scale));
  const height = Math.max(1, Math.round(sh * scale));
  const big = draw(s, src, width, height);

  let quality = 0.8;
  let full = await encode(s, big, quality);
  while (full.size > TARGET_BYTES && quality > 0.5) {
    quality -= 0.1;
    full = await encode(s, big, quality);
  }
  const m = Math.min(1, MEDIUM_EDGE / Math.max(width, height));
  const medium = m < 1 ? await encode(s, draw(s, big, Math.max(1, Math.round(width * m)), Math.max(1, Math.round(height * m))), 0.78) : full;
  const t = Math.min(1, THUMB_W / width, THUMB_H / height);
  const thumb = await encode(s, draw(s, big, Math.max(1, Math.round(width * t)), Math.max(1, Math.round(height * t))), 0.75);
  big.width = big.height = 0; // free the memory now; phones have little
  return { full, medium, thumb, width, height };
}
