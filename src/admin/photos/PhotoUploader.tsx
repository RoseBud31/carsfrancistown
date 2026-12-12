// Photo picker for the advert form (brief 8.2): camera or gallery, several at
// once, drag the handle to reorder, tap a photo to make it the cover, remove,
// and a progress bar per photo while it uploads.
import { useRef, useState, type PointerEvent as RPointerEvent, type KeyboardEvent } from "react";
import { Camera, GripVertical, ImagePlus, RotateCcw, X } from "lucide-react";
import { imgSrc } from "../../shared/img";
import type { Photo } from "./usePhotos";

interface Props {
  photos: Photo[];
  max: number;
  error?: string;
  onAdd: (files: FileList | File[]) => void;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
  onMove: (key: string, to: number) => void;
}

const STATUS: Record<string, string> = { queued: "Waiting", compressing: "Preparing", uploading: "Uploading" };

export function PhotoUploader({ photos, max, error, onAdd, onRemove, onRetry, onMove }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ key: string; dx: number; dy: number; target: number } | null>(null);
  const [dropping, setDropping] = useState(false);
  const full = photos.length >= max;

  const pick = (list: FileList | null) => {
    if (list?.length) onAdd(list);
  };

  // Drag to reorder, by the handle, so a finger on a photo still scrolls the page.
  const start = (e: RPointerEvent<HTMLButtonElement>, key: string, index: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const tiles = Array.from(grid.current?.children ?? []) as HTMLElement[];
    const rects = tiles.map((t) => t.getBoundingClientRect());
    const x0 = e.clientX;
    const y0 = e.clientY;
    let target = index;
    const moveTo = (ev: PointerEvent) => {
      let best = index;
      let bestD = Infinity;
      rects.forEach((r, i) => {
        const d = Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2));
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      target = best;
      setDrag({ key, dx: ev.clientX - x0, dy: ev.clientY - y0, target });
    };
    const end = () => {
      handle.removeEventListener("pointermove", moveTo);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      setDrag(null);
      if (target !== index) onMove(key, target);
    };
    setDrag({ key, dx: 0, dy: 0, target });
    handle.addEventListener("pointermove", moveTo);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  };

  const keyMove = (e: KeyboardEvent<HTMLButtonElement>, key: string, index: number) => {
    const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    const to = index + step;
    if (to >= 0 && to < photos.length) {
      onMove(key, to);
      requestAnimationFrame(() => (grid.current?.children[to]?.querySelector("[data-handle]") as HTMLElement | null)?.focus());
    }
  };

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDropping(false);
        pick(e.dataTransfer.files);
      }}
      className={dropping ? "outline-2 outline-offset-4 outline-ink" : ""}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-ink btn-sm" onClick={() => camera.current?.click()} disabled={full}>
          <Camera className="size-[18px]" strokeWidth={1.75} aria-hidden />
          Take photo
        </button>
        <button type="button" className="btn btn-sm bg-paper-2 hover:bg-paper-3" onClick={() => gallery.current?.click()} disabled={full}>
          <ImagePlus className="size-[18px]" strokeWidth={1.75} aria-hidden />
          Choose photos
        </button>
        <span className="ml-auto text-sm text-muted tabular-nums" aria-live="polite">
          {photos.length} of {max}
        </span>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />

      {photos.length > 0 && (
        <>
          <ol ref={grid} className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5" aria-label="Photos, the first is the cover">
            {photos.map((p, i) => {
              const dragging = drag?.key === p.key;
              const thumb = p.thumb ? imgSrc(p.thumb) : undefined;
              const busy = p.kind === "new" && p.status !== "done" && p.status !== "error";
              return (
                <li
                  key={p.key}
                  className={`relative aspect-4/3 bg-paper-2 ${dragging ? "z-(--z-raised) opacity-90 outline-2 outline-ink" : ""} ${
                    drag && !dragging && drag.target === i ? "outline-2 outline-offset-2 outline-ink" : ""
                  }`}
                  style={dragging ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
                >
                  <button
                    type="button"
                    onClick={() => i > 0 && onMove(p.key, 0)}
                    aria-label={i === 0 ? `Photo 1, the cover` : `Photo ${i + 1}. Make it the cover`}
                    className="block size-full"
                  >
                    {thumb ? (
                      <img src={thumb} alt="" className={`size-full object-cover ${busy ? "opacity-70" : ""}`} draggable={false} />
                    ) : (
                      <span className="grid size-full place-items-center px-2 text-center text-xs text-muted">{p.kind === "new" ? p.name : ""}</span>
                    )}
                  </button>

                  {i === 0 && <span className="pointer-events-none absolute top-0 left-0 bg-accent px-1.5 py-0.5 text-xs font-medium text-accent-ink">Cover</span>}

                  {p.kind === "new" && busy && (
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col">
                      <span className="self-start bg-ink/80 px-1.5 py-0.5 text-xs text-paper">{STATUS[p.status]}</span>
                      <span className="h-1 bg-ink/30">
                        <span
                          className="block h-full origin-left bg-accent transition-transform duration-(--dur-short)"
                          style={{ transform: `scaleX(${p.status === "uploading" ? Math.max(0.05, p.progress) : 0.02})` }}
                        />
                      </span>
                    </span>
                  )}

                  {p.kind === "new" && p.status === "error" && (
                    <div className="absolute inset-0 flex flex-col items-start justify-end gap-1 bg-paper/90 p-1.5">
                      <p className="text-xs leading-tight text-error">{p.error}</p>
                      <button type="button" onClick={() => onRetry(p.key)} className="link flex items-center gap-1 text-xs font-medium">
                        <RotateCcw className="size-3.5" strokeWidth={1.75} aria-hidden />
                        Try again
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onRemove(p.key)}
                    aria-label={`Remove photo ${i + 1}`}
                    className="absolute top-0 right-0 grid size-9 place-items-center bg-ink/75 text-paper hover:bg-ink"
                  >
                    <X className="size-4" strokeWidth={2} aria-hidden />
                  </button>
                  {photos.length > 1 && (
                    <button
                      type="button"
                      data-handle
                      onPointerDown={(e) => start(e, p.key, i)}
                      onKeyDown={(e) => keyMove(e, p.key, i)}
                      aria-label={`Move photo ${i + 1}. Drag, or use the arrow keys`}
                      className="absolute right-0 bottom-0 grid size-9 cursor-grab touch-none place-items-center bg-paper/85 text-ink hover:bg-paper active:cursor-grabbing"
                    >
                      <GripVertical className="size-4" strokeWidth={2} aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-sm text-muted">Tap a photo to make it the cover. Drag the handle to change the order.</p>
        </>
      )}
      <p className="field-error" role={error ? "alert" : undefined}>
        {error}
      </p>
    </div>
  );
}
