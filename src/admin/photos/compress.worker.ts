// Web Worker: decodes (with EXIF orientation), resizes and encodes one photo
// at a time, off the main thread.
import { shrink, type Surface } from "./compress-core";

const post = (msg: unknown) => (self as unknown as { postMessage(m: unknown): void }).postMessage(msg);

const surface: Surface = {
  make: (w, h) => new OffscreenCanvas(w, h),
  encode: (c, type, quality) => (c as OffscreenCanvas).convertToBlob({ type, quality }),
};

self.onmessage = async (e: MessageEvent<{ id: number; file: Blob }>) => {
  const { id, file } = e.data;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const out = await shrink(surface, bitmap, bitmap.width, bitmap.height);
    post({ id, ...out });
  } catch (err) {
    post({ id, error: err instanceof Error ? err.name : "failed" });
  } finally {
    bitmap?.close();
  }
};
