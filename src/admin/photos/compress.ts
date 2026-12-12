// Browser-side photo processing (brief 9): fix the camera's orientation,
// resize to 1600px on the long edge, encode WebP (JPEG where the browser can't
// encode WebP) aiming for 300 KB or less, and make a 960px copy for phones and
// a thumbnail for cards.
// Drawing onto a canvas drops all EXIF data, including GPS location.
//
// The work runs in a Web Worker where the browser supports OffscreenCanvas,
// so the form stays responsive while ten 12-megapixel photos are prepared.
// Otherwise it runs here, one photo at a time.
import { shrink, type Compressed, type Surface } from "./compress-core";

export type { Compressed };

export class PhotoError extends Error {}

const UNREADABLE = "This phone's photo format can't be read here. Take the photo again, or choose a JPEG.";

// ---- Worker ----------------------------------------------------------------

let worker: Worker | null | undefined;
let nextId = 0;
const waiting = new Map<number, { resolve: (c: Compressed) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof OffscreenCanvas === "undefined" || typeof Worker === "undefined") throw new Error("unsupported");
    worker = new Worker(new URL("./compress.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; error?: string } & Partial<Compressed>>) => {
      const job = waiting.get(e.data.id);
      if (!job) return;
      waiting.delete(e.data.id);
      if (e.data.error) job.reject(new WorkerFailed(e.data.error));
      else job.resolve(e.data as Compressed);
    };
    worker.onerror = () => {
      // The worker couldn't start (old browser, blocked): finish on the main thread.
      for (const job of waiting.values()) job.reject(new WorkerFailed("crashed"));
      waiting.clear();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

class WorkerFailed extends Error {}

function inWorker(w: Worker, file: Blob): Promise<Compressed> {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject });
    w.postMessage({ id, file });
  });
}

// ---- Main thread fallback --------------------------------------------------

const domSurface: Surface = {
  make: (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h }),
  encode: (c, type, quality) => new Promise((resolve) => (c as HTMLCanvasElement).toBlob(resolve, type, quality)),
};

async function onMainThread(file: Blob): Promise<Compressed> {
  let src: ImageBitmap | HTMLImageElement;
  try {
    src = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // An <img> applies the EXIF orientation by default.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      src = img;
    } catch {
      throw new PhotoError(UNREADABLE);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  try {
    const w = "naturalWidth" in src ? src.naturalWidth : src.width;
    const h = "naturalHeight" in src ? src.naturalHeight : src.height;
    if (!w || !h) throw new PhotoError("That photo looks empty.");
    return await shrink(domSurface, src, w, h);
  } finally {
    if ("close" in src) src.close();
  }
}

// ----------------------------------------------------------------------------

export async function compressPhoto(file: File): Promise<Compressed> {
  if (file.type && !file.type.startsWith("image/")) throw new PhotoError("That file isn't a photo.");
  if (file.size > 40 * 1024 * 1024) throw new PhotoError("That photo is over 40 MB. Choose a smaller one.");
  const w = getWorker();
  if (w) {
    try {
      return await inWorker(w, file);
    } catch (e) {
      if (!(e instanceof WorkerFailed)) throw e;
      // Decoding failed in the worker (some formats only decode via <img>), or it crashed: try here.
    }
  }
  return onMainThread(file);
}
