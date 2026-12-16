// Shared pieces for the Owner's settings screens: loading all sections once,
// a draft per screen with Save and Reset to default, image uploads, and a
// reorderable list.
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowDown, ArrowUp, ImageUp, Trash2 } from "lucide-react";
import type { SettingsSection, SiteSettings } from "../../shared/settings-defaults";
import type { AiKeyInfo } from "../../shared/ai-providers";
import { api, ApiError } from "../api";
import { Modal } from "../ui";

/** The AI key's state; the key itself never reaches the browser. */
export type KeyStatus = { key: AiKeyInfo | null; envKey: boolean; canStore: boolean };
type ChatStatus = KeyStatus & { ready: boolean; today: number };
type Store = {
  values: SiteSettings;
  defaults: SiteSettings;
  chat: ChatStatus;
  setKeyStatus: (k: KeyStatus) => void;
  set: <K extends SettingsSection>(section: K, value: SiteSettings[K]) => void;
};

const SettingsContext = createContext<Store | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<{ values: SiteSettings; defaults: SiteSettings; chat: ChatStatus } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ values: SiteSettings; defaults: SiteSettings; chat: ChatStatus }>("/settings")
      .then(setData)
      .catch((e: ApiError) => setError(e.message));
  }, []);
  if (error) return <p role="alert" className="text-error">{error}</p>;
  if (!data) return <p className="text-muted">Loading settings</p>;
  const set: Store["set"] = (section, value) => setData((d) => (d ? { ...d, values: { ...d.values, [section]: value } } : d));
  const setKeyStatus = (k: KeyStatus) =>
    setData((d) => (d ? { ...d, chat: { ...d.chat, ...k, ready: Boolean(k.key) || k.envKey } } : d));
  return <SettingsContext.Provider value={{ ...data, set, setKeyStatus }}>{children}</SettingsContext.Provider>;
}

/** Whether the AI key is set, and today's chat message count. */
export function useChatStatus(): ChatStatus & { setKeyStatus: (k: KeyStatus) => void } {
  const s = useStore();
  return { ...s.chat, setKeyStatus: s.setKeyStatus };
}

function useStore(): Store {
  const s = useContext(SettingsContext);
  if (!s) throw new Error("useSection outside SettingsProvider");
  return s;
}

/** A section's saved value, the draft being edited, and Save / Reset. */
export function useSection<K extends SettingsSection>(section: K) {
  const store = useStore();
  const saved = store.values[section];
  const [draft, setDraft] = useState<SiteSettings[K]>(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"" | "saving" | "saved" | "reset">("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <F extends keyof SiteSettings[K]>(field: F, value: SiteSettings[K][F]) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setStatus("");
  };

  const save = async () => {
    setStatus("saving");
    setErrors({});
    try {
      const r = await api<{ value: SiteSettings[K] }>(`/settings/${section}`, { method: "PUT", body: draft });
      store.set(section, r.value);
      setDraft(r.value);
      setStatus("saved");
    } catch (e) {
      const ae = e as ApiError;
      setErrors(ae.fields ?? { _: ae.message });
      setStatus("");
    }
  };

  const reset = async () => {
    setStatus("saving");
    setErrors({});
    try {
      const r = await api<{ value: SiteSettings[K] }>(`/settings/${section}`, { method: "DELETE" });
      store.set(section, r.value);
      setDraft(r.value);
      setStatus("reset");
    } catch (e) {
      setErrors({ _: (e as ApiError).message });
      setStatus("");
    }
  };

  return { draft, setDraft, set, saved, defaults: store.defaults[section], errors, status, dirty, save, reset };
}

export type Section<K extends SettingsSection> = ReturnType<typeof useSection<K>>;

/** Screen heading with a way back to the settings list. */
export function ScreenHead({ title, intro }: { title: string; intro?: ReactNode }) {
  return (
    <header>
      <Link to="/admin/settings" className="link text-sm">
        Site settings
      </Link>
      <h1 className="mt-3 text-display-s leading-none">{title}</h1>
      {intro && <p className="mt-4 max-w-[60ch] text-muted">{intro}</p>}
    </header>
  );
}

/** The bar under every settings form: Save, Reset to default, and what happened. */
export function SaveBar({ s, label }: { s: Pick<Section<SettingsSection>, "save" | "reset" | "status" | "dirty" | "errors">; label: string }) {
  const [confirm, setConfirm] = useState(false);
  const others = Object.entries(s.errors).filter(([k]) => k !== "_");
  return (
    <>
      <div className="sticky bottom-0 z-(--z-sticky) -mx-4 border-t border-rule bg-paper px-4 py-3 sm:mx-0 sm:px-0">
        {(s.errors._ || others.length > 0) && (
          <div role="alert" className="mb-3 text-sm text-error">
            {s.errors._ ?? `Check ${others.length === 1 ? "this field" : `these ${others.length} fields`}: ${others.slice(0, 3).map(([, m]) => m).join("; ")}`}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className="btn btn-ink" onClick={s.save} disabled={!s.dirty || s.status === "saving"} aria-busy={s.status === "saving"}>
            {s.status === "saving" ? "Saving" : "Save changes"}
          </button>
          <button type="button" className="link flex h-11 items-center" onClick={() => setConfirm(true)} disabled={s.status === "saving"}>
            Reset to default
          </button>
          <p role="status" className="text-sm text-muted">
            {s.status === "saved" && (
              <>
                Saved. It shows on the site from the next page load.{" "}
                <a href="/" target="_blank" rel="noopener" className="link">
                  Open the site
                </a>
              </>
            )}
            {s.status === "reset" && "Back to the default. It shows on the site from the next page load."}
            {!s.status && s.dirty && "Unsaved changes"}
          </p>
        </div>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Reset ${label.toLowerCase()}?`}>
        <p>Everything on this screen goes back to how it was when the site was built. Your saved changes here are lost.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-ink"
            autoFocus
            onClick={() => {
              setConfirm(false);
              void s.reset();
            }}
          >
            Reset to default
          </button>
          <button type="button" className="btn btn-line" onClick={() => setConfirm(false)}>
            Keep my changes
          </button>
        </div>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------------------
// Uploads

export type AssetKind = "logo" | "logoMobile" | "icon32" | "icon180" | "icon192" | "icon512" | "hero" | "og";

export async function uploadAsset(kind: AssetKind, file: Blob, name = "image"): Promise<string> {
  const form = new FormData();
  form.append("kind", kind);
  form.append("file", file, name);
  let res: Response;
  try {
    res = await fetch("/api/admin/settings/assets", { method: "POST", body: form, credentials: "same-origin", headers: { accept: "application/json" } });
  } catch {
    throw new ApiError(0, "The image didn't upload. Check your connection.");
  }
  const data = (await res.json().catch(() => ({}))) as { key?: string; message?: string };
  if (res.status !== 201 || !data.key) throw new ApiError(res.status, data.message ?? "The image didn't upload. Try again.");
  return data.key;
}

export const assetUrl = (key: string) => `/img/${key}`;

/** One image slot: preview, upload or replace, remove. */
export function ImageSlot({
  label, hint, value, onChange, kind, accept, previewClass = "h-16", error, prepare,
}: {
  label: string;
  hint?: ReactNode;
  value: string;
  onChange: (key: string) => void;
  kind: AssetKind;
  accept: string;
  previewClass?: string;
  error?: string;
  /** Turn the picked file into what gets uploaded (e.g. resize a photo). */
  prepare?: (file: File) => Promise<Blob>;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      onChange(await uploadAsset(kind, prepare ? await prepare(file) : file, file.name));
    } catch (e) {
      setErr((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <p className="label" id={`${id}-label`}>
        {label}
      </p>
      {hint && <p className="mt-1 max-w-[56ch] text-sm text-muted">{hint}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {value ? (
          <img src={assetUrl(value)} alt="" className={`${previewClass} w-auto max-w-full bg-paper-2 object-contain`} />
        ) : (
          <span className={`${previewClass} grid aspect-[2/1] place-items-center bg-paper-2 px-4 text-sm text-muted`}>None</span>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="btn btn-line btn-sm cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
            <ImageUp className="size-4" strokeWidth={1.75} aria-hidden />
            {busy ? "Uploading" : value ? "Replace" : "Upload"}
            <input
              type="file"
              accept={accept}
              className="sr-only"
              aria-labelledby={`${id}-label`}
              disabled={busy}
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {value && (
            <button type="button" className="link flex h-11 items-center gap-1.5" onClick={() => onChange("")}>
              <Trash2 className="size-4" strokeWidth={1.75} aria-hidden />
              Remove
            </button>
          )}
        </div>
      </div>
      <p className="field-error" role={err || error ? "alert" : undefined}>
        {err || error}
      </p>
    </div>
  );
}

/** Scales a photo down to fit maxEdge and re-encodes it as WebP (JPEG where WebP isn't supported). */
export async function shrinkPhoto(file: File, maxEdge = 2000): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.82));
  const out = (await blob("image/webp")) ?? (await blob("image/jpeg"));
  if (!out) throw new ApiError(0, "Couldn't read that photo. Try a JPG or PNG.");
  return out;
}

// ---------------------------------------------------------------------------
// Reordering

/** Up / down buttons for item i of n. */
export function MoveButtons({ i, n, onMove, label }: { i: number; n: number; onMove: (from: number, to: number) => void; label: string }) {
  return (
    <span className="flex shrink-0">
      <button type="button" className="grid size-11 place-items-center disabled:opacity-30" disabled={i === 0} onClick={() => onMove(i, i - 1)} aria-label={`Move ${label} up`}>
        <ArrowUp className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
      <button type="button" className="grid size-11 place-items-center disabled:opacity-30" disabled={i === n - 1} onClick={() => onMove(i, i + 1)} aria-label={`Move ${label} down`}>
        <ArrowDown className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
    </span>
  );
}

export function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** A labelled checkbox that looks like the rest of the dashboard's toggles. */
export function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="chip w-fit">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}
