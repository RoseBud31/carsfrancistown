// The advert form's photos: ones already saved, and new ones that are
// compressed and uploaded as soon as they're picked, so Publish doesn't wait.
// One photo is compressed at a time (phones run out of memory otherwise) and
// two upload at once.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, uploadPhoto } from "../api";
import { compressPhoto, PhotoError } from "./compress";
import type { AdminPhoto, PhotoRef } from "../../shared/schemas/listing";

export type Photo =
  | { key: string; kind: "saved"; id: number; full: string; thumb: string; width: number; height: number }
  | {
      key: string;
      kind: "new";
      status: "queued" | "compressing" | "uploading" | "done" | "error";
      progress: number;
      name: string;
      full?: string; // blob: URLs for the local preview
      thumb?: string;
      width?: number;
      height?: number;
      uploadId?: string;
      error?: string;
    };

const UPLOADS_AT_ONCE = 2;
let seq = 0;

export function usePhotos(initial: AdminPhoto[] = []) {
  const [photos, setPhotos] = useState<Photo[]>(() => initial.map(fromSaved));
  const files = useRef(new Map<string, File>());
  const queue = useRef<string[]>([]);
  const aborts = useRef(new Map<string, AbortController>());
  const running = useRef(0);
  const compressing = useRef<Promise<unknown>>(Promise.resolve());
  const urls = useRef(new Set<string>());
  const live = useRef(true);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  const patch = useCallback((key: string, p: Partial<Extract<Photo, { kind: "new" }>>) => {
    if (!live.current) return;
    setPhotos((list) => list.map((x) => (x.key === key && x.kind === "new" ? { ...x, ...p } : x)));
  }, []);

  const work = useCallback(async () => {
    running.current++;
    try {
      for (let key = queue.current.shift(); key; key = queue.current.shift()) {
        const file = files.current.get(key);
        if (!file) continue;
        const ctrl = new AbortController();
        aborts.current.set(key, ctrl);
        try {
          patch(key, { status: "compressing", progress: 0, error: undefined });
          // Wait for the previous compression to finish before starting this one.
          const job = compressing.current.then(() => compressPhoto(file));
          compressing.current = job.catch(() => undefined);
          const c = await job;
          if (ctrl.signal.aborted) continue;
          const full = URL.createObjectURL(c.full);
          const thumb = URL.createObjectURL(c.thumb);
          urls.current.add(full).add(thumb);
          patch(key, { status: "uploading", full, thumb, width: c.width, height: c.height });
          let shown = 0;
          const res = await uploadPhoto(
            c.full,
            c.medium,
            c.thumb,
            (f) => {
              // Re-render only every 10%, not on every progress event.
              if (f - shown >= 0.1) patch(key, { progress: (shown = f) });
            },
            ctrl.signal,
          );
          if (ctrl.signal.aborted) {
            void api(`/uploads/${res.id}`, { method: "DELETE" }).catch(() => undefined);
            continue;
          }
          files.current.delete(key);
          patch(key, { status: "done", progress: 1, uploadId: res.id });
        } catch (e) {
          if (ctrl.signal.aborted) continue;
          const message = e instanceof PhotoError || e instanceof ApiError ? e.message : "This photo couldn't be prepared. Try another.";
          patch(key, { status: "error", error: message });
        } finally {
          aborts.current.delete(key);
        }
      }
    } finally {
      running.current--;
    }
  }, [patch]);

  const pump = useCallback(() => {
    while (running.current < UPLOADS_AT_ONCE && queue.current.length > 0) void work();
  }, [work]);

  const add = useCallback(
    (list: FileList | File[], max: number) => {
      const room = Math.max(0, max - photosRef.current.length);
      const picked = Array.from(list).slice(0, room);
      const items: Photo[] = picked.map((file) => {
        const key = `n${++seq}`;
        files.current.set(key, file);
        queue.current.push(key);
        return { key, kind: "new", status: "queued", progress: 0, name: file.name };
      });
      setPhotos((p) => [...p, ...items]);
      pump();
      return Array.from(list).length - picked.length; // how many didn't fit
    },
    [pump],
  );

  const remove = useCallback((key: string) => {
    const p = photosRef.current.find((x) => x.key === key);
    if (!p) return;
    if (p.kind === "new") {
      aborts.current.get(key)?.abort();
      files.current.delete(key);
      queue.current = queue.current.filter((k) => k !== key);
      if (p.uploadId) void api(`/uploads/${p.uploadId}`, { method: "DELETE" }).catch(() => undefined);
    }
    setPhotos((list) => list.filter((x) => x.key !== key));
  }, []);

  const retry = useCallback(
    (key: string) => {
      if (!files.current.has(key)) return;
      patch(key, { status: "queued", progress: 0, error: undefined });
      queue.current.push(key);
      pump();
    },
    [patch, pump],
  );

  const move = useCallback((key: string, to: number) => {
    setPhotos((list) => {
      const from = list.findIndex((x) => x.key === key);
      if (from < 0 || to < 0 || to >= list.length || from === to) return list;
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }, []);

  /** After a save: what the server returned becomes the saved set. */
  const reset = useCallback((saved: AdminPhoto[]) => {
    for (const a of aborts.current.values()) a.abort();
    files.current.clear();
    queue.current = [];
    setPhotos(saved.map(fromSaved));
  }, []);

  useEffect(() => {
    live.current = true;
    const created = urls.current;
    const pending = aborts.current;
    return () => {
      live.current = false;
      for (const a of pending.values()) a.abort();
      // Photos uploaded for an advert that was never saved: tidy up now rather
      // than wait for the nightly job. (Ones that were saved are already gone
      // from the uploads table, so this does nothing for them.)
      for (const p of photosRef.current) {
        if (p.kind === "new" && p.uploadId) {
          void api(`/uploads/${p.uploadId}`, { method: "DELETE" }).catch(() => undefined);
        }
      }
      for (const u of created) URL.revokeObjectURL(u);
    };
  }, []);

  const waiting = photos.filter((p) => p.kind === "new" && p.status !== "done" && p.status !== "error").length;
  const failed = photos.filter((p) => p.kind === "new" && p.status === "error").length;

  return { photos, add, remove, retry, move, reset, waiting, failed };
}

function fromSaved(p: AdminPhoto): Photo {
  return { key: `s${p.id}`, kind: "saved", id: p.id, full: p.key_full, thumb: p.key_thumb, width: p.width, height: p.height };
}

/** The photo list as the API wants it, in order. Only finished uploads. */
export function photoRefs(photos: Photo[]): PhotoRef[] {
  return photos.flatMap((p): PhotoRef[] => (p.kind === "saved" ? [{ id: p.id }] : p.uploadId ? [{ upload: p.uploadId }] : []));
}
