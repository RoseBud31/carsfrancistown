// Theme and branding (brief 7.1): colours with a live preview and a contrast
// check, the font, corner style, logos and the favicon. The favicon is turned
// into the four PNG icon sizes here in the browser, then each is uploaded.
import { useId, useState, type CSSProperties } from "react";
import { ImageUp, Trash2 } from "lucide-react";
import {
  CONTRAST_PAIRS, FONTS, THEME_COLOURS, contrast, themeVars, type FontId, type ThemeSettings,
} from "../../shared/settings-defaults";
import type { ApiError } from "../api";
import { Field, inputProps } from "../ui";
import { ImageSlot, SaveBar, ScreenHead, assetUrl, uploadAsset, useSection } from "./shared";

const COLOUR_LABELS: Record<(typeof THEME_COLOURS)[number], { label: string; hint: string }> = {
  primary: { label: "Brand colour", hint: "Main buttons, the hero panel, highlights" },
  primaryText: { label: "Text on the brand colour", hint: "Usually near black on yellow" },
  background: { label: "Background", hint: "The page" },
  surface: { label: "Panels", hint: "Side panels, photo placeholders, the footer" },
  text: { label: "Text", hint: "Headings and body text" },
  muted: { label: "Muted text", hint: "Dates, hints, secondary details" },
  accent: { label: "Dark band", hint: "The services band and photo counters" },
};

const HEX = /^#[0-9a-f]{6}$/i;

export function ThemeScreen() {
  const s = useSection("theme");
  const t = s.draft;
  const id = useId();
  const valid = THEME_COLOURS.every((k) => HEX.test(t[k]));
  const warnings = valid
    ? CONTRAST_PAIRS.map((p) => ({ ...p, ratio: contrast(t[p.fg], t[p.bg]) })).filter((p) => p.ratio < 4.5)
    : [];

  return (
    <div className="flex flex-col gap-12">
      <ScreenHead title="Theme and branding" intro="Colours, font, corners, logo and the little icon in the browser tab." />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <section aria-labelledby={`${id}-colours`} className="flex flex-col gap-1">
          <h2 id={`${id}-colours`} className="mb-5 text-2xl leading-none">
            Colours
          </h2>
          {THEME_COLOURS.map((k) => (
            <ColourField
              key={k}
              id={`${id}-${k}`}
              label={COLOUR_LABELS[k].label}
              hint={COLOUR_LABELS[k].hint}
              value={t[k]}
              error={s.errors[k]}
              onChange={(v) => s.set(k, v)}
            />
          ))}
          <div role="status" aria-live="polite">
            {warnings.length > 0 && (
              <div className="border-l-4 border-error pl-4">
                <p className="font-medium">Some text may be hard to read</p>
                <ul className="mt-2 flex flex-col gap-1 text-sm">
                  {warnings.map((w) => (
                    <li key={w.label}>
                      {w.label}: contrast {w.ratio.toFixed(1)} to 1. Aim for at least 4.5 to 1.
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        <div className="lg:sticky lg:top-6">
          <h2 className="text-2xl leading-none">Preview</h2>
          <p className="mt-2 text-sm text-muted">How the site looks with these settings. Nothing changes on the site until you save.</p>
          {valid ? <Preview t={t} /> : <p className="mt-4 text-sm text-error">Fix the colours to see the preview.</p>}
        </div>
      </div>

      <section aria-labelledby={`${id}-type`} className="flex flex-col gap-6">
        <h2 id={`${id}-type`} className="text-2xl leading-none">
          Font and corners
        </h2>
        <fieldset>
          <legend className="label mb-2">Font</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(FONTS) as FontId[]).map((f) => (
              <label key={f} className="flex min-h-11 cursor-pointer items-center gap-3 border border-rule px-3 py-2 has-checked:border-ink has-checked:bg-paper-2">
                <input type="radio" name={`${id}-font`} checked={t.font === f} onChange={() => s.set("font", f)} />
                <span style={{ fontFamily: FONTS[f].display }} className="text-lg font-bold">
                  {FONTS[f].label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label mb-2">Corners</legend>
          <div className="segments">
            {(["sharp", "rounded"] as const).map((c) => (
              <label key={c}>
                <input type="radio" name={`${id}-corners`} checked={t.corners === c} onChange={() => s.set("corners", c)} />
                <span>{c === "sharp" ? "Sharp" : "Rounded"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section aria-labelledby={`${id}-logo`} className="flex flex-col gap-8">
        <h2 id={`${id}-logo`} className="text-2xl leading-none">
          Logo and icon
        </h2>
        <ImageSlot
          label="Logo"
          hint="SVG or PNG, under 1 MB. Without one, the site shows the name as text."
          kind="logo"
          accept="image/svg+xml,image/png,image/webp,image/jpeg"
          value={t.logo}
          onChange={(k) => s.set("logo", k)}
          error={s.errors.logo}
        />
        <ImageSlot
          label="Small-screen logo (optional)"
          hint="A shorter or square version for phones. Without one, phones show the main logo."
          kind="logoMobile"
          accept="image/svg+xml,image/png,image/webp,image/jpeg"
          value={t.logoMobile}
          onChange={(k) => s.set("logoMobile", k)}
          error={s.errors.logoMobile}
        />
        <FaviconSlot t={t} onChange={(icons) => s.setDraft((d) => ({ ...d, ...icons }))} />
      </section>

      <SaveBar s={s} label="Theme and branding" />
    </div>
  );
}

function ColourField({ id, label, hint, value, error, onChange }: { id: string; label: string; hint: string; value: string; error?: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  // Follow outside changes (reset, save) without fighting the person typing.
  if (value !== lastValue) {
    setLastValue(value);
    setText(value);
  }
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <div className="flex items-center gap-3">
        <input
          type="color"
          value={HEX.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label}, colour picker`}
          className="h-11 w-14 shrink-0 cursor-pointer border border-rule bg-paper p-1"
        />
        <input
          {...inputProps(id, error)}
          type="text"
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          value={text}
          onChange={(e) => {
            const v = e.target.value.trim();
            setText(v);
            onChange(/^#?[0-9a-f]{6}$/i.test(v) ? `#${v.replace("#", "").toLowerCase()}` : v);
          }}
          className="input max-w-[10rem] font-mono"
        />
      </div>
    </Field>
  );
}

/** A small mock of the site, drawn with the draft theme. */
function Preview({ t }: { t: ThemeSettings }) {
  const style = { ...themeVars(t), fontFamily: "var(--font-body)" } as CSSProperties;
  return (
    <div style={style} className="mt-4 overflow-hidden border border-rule bg-paper text-ink" aria-hidden>
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        {t.logo ? (
          <img src={assetUrl(t.logo)} alt="" className="h-8 w-auto max-w-[10rem] object-contain" />
        ) : (
          <span className="wordmark">
            <b>Cars</b>
            <span>Francistown</span>
          </span>
        )}
        <span className="text-sm">Cars for sale</span>
      </div>
      <div className="m-4 mt-0 rounded-(--radius-card) bg-field p-5 text-field-ink">
        <p style={{ fontFamily: "var(--font-display)" }} className="text-2xl leading-none font-bold tracking-tight">
          Find your next car in Francistown
        </p>
        <p className="mt-2 text-sm">Cars, rentals, mechanics and parts.</p>
        <span className="btn btn-ink btn-sm mt-4">Search</span>
      </div>
      <div className="grid grid-cols-2 gap-3 px-4 pb-4">
        <div>
          <div className="aspect-[4/3] rounded-(--radius-card) bg-paper-2" />
          <p className="mt-2 text-sm font-medium">Toyota Hilux 2.8 GD-6</p>
          <p style={{ fontFamily: "var(--font-display)" }} className="font-bold">
            P 389,000
          </p>
          <p className="text-xs text-muted">2019, 84,000 km</p>
          <span className="btn btn-yellow btn-sm mt-2">WhatsApp</span>
        </div>
        <div className="flex flex-col justify-between rounded-(--radius-card) bg-night p-3 text-night-ink">
          <p className="text-sm font-medium">Mechanics, towing and more</p>
          <p className="text-xs text-night-muted">Local businesses</p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

const ICON_SIZES = [
  { kind: "icon32", size: 32 },
  { kind: "icon180", size: 180 },
  { kind: "icon192", size: 192 },
  { kind: "icon512", size: 512 },
] as const;
type Icons = Pick<ThemeSettings, "icon32" | "icon180" | "icon192" | "icon512">;

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // Decoded; the object URL is no longer needed.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** Draws the image centred in a square of the given size, as a PNG. */
async function iconPng(img: HTMLImageElement, size: number, background: string | null): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, size, size);
  }
  const w = img.naturalWidth || 512;
  const h = img.naturalHeight || 512;
  // Home-screen icons get a margin so the system's rounded mask doesn't clip them.
  const box = background ? size * 0.8 : size;
  const scale = Math.min(box / w, box / h);
  const dw = w * scale;
  const dh = h * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png"));
}

function FaviconSlot({ t, onChange }: { t: ThemeSettings; onChange: (icons: Icons) => void }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("Use an image under 2 MB.");
      let img: HTMLImageElement;
      try {
        img = await loadImage(file);
      } catch {
        throw new Error("Couldn't read that image. Use a square PNG or SVG.");
      }
      const keys = {} as Icons;
      for (const { kind, size } of ICON_SIZES) {
        // The tab icon keeps its transparency; home-screen icons get the background colour.
        const blob = await iconPng(img, size, kind === "icon32" ? null : t.background);
        keys[kind] = await uploadAsset(kind, blob, `${kind}.png`);
      }
      onChange(keys);
    } catch (e) {
      setErr((e as ApiError | Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <p className="label" id={`${id}-label`}>
        Browser tab and home-screen icon
      </p>
      <p className="mt-1 max-w-[56ch] text-sm text-muted">
        A square PNG or SVG, at least 512 by 512 pixels. The four icon sizes are made from it for you.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {t.icon32 ? (
          <span className="flex items-end gap-3">
            <img src={assetUrl(t.icon32)} alt="" width={32} height={32} />
            <img src={assetUrl(t.icon180)} alt="" width={64} height={64} className="rounded-[14px]" />
          </span>
        ) : (
          <span className="flex items-end gap-3">
            <img src="/brand/icon-32.png" alt="" width={32} height={32} />
            <span className="text-sm text-muted">Built-in icon</span>
          </span>
        )}
        <label className="btn btn-line btn-sm cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
          <ImageUp className="size-4" strokeWidth={1.75} aria-hidden />
          {busy ? "Making icons" : t.icon32 ? "Replace" : "Upload"}
          <input
            type="file"
            accept="image/png,image/svg+xml,image/webp,image/jpeg"
            className="sr-only"
            aria-labelledby={`${id}-label`}
            disabled={busy}
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {t.icon32 && (
          <button type="button" className="link flex h-11 items-center gap-1.5" onClick={() => onChange({ icon32: "", icon180: "", icon192: "", icon512: "" })}>
            <Trash2 className="size-4" strokeWidth={1.75} aria-hidden />
            Use the built-in icon
          </button>
        )}
      </div>
      <p className="field-error" role={err ? "alert" : undefined}>
        {err}
      </p>
    </div>
  );
}
