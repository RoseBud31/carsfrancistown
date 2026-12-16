// The plainer settings screens: contact details, social links, announcement
// bar, SEO, AI chat and system (brief 7.2 to 7.5).
import { useId, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { formatPhone } from "../../shared/phone";
import { SOCIAL_NETWORKS } from "../../shared/settings-defaults";
import { Field, inputProps } from "../ui";
import { AiKeyPanel } from "./AiKeyPanel";
import { ImageSlot, MoveButtons, SaveBar, ScreenHead, Toggle, move, shrinkPhoto, useChatStatus, useSection, type Section } from "./shared";

/** Any section's draft, loosely typed for the field helpers below. */
type Loose = { draft: object; errors: Record<string, string>; set: (field: never, value: never) => void };
const val = (s: Loose, field: string) => (s.draft as Record<string, unknown>)[field];

/** A text box bound to one field of a section. */
function Text({
  s, field, label, hint, type = "text", rows, inputMode, autoComplete,
}: {
  s: Loose;
  field: string;
  label: ReactNode;
  hint?: ReactNode;
  type?: "text" | "email" | "tel" | "url";
  rows?: number;
  inputMode?: "text" | "tel" | "email" | "url" | "numeric";
  autoComplete?: string;
}) {
  const id = `f-${field}`;
  const error = s.errors[field];
  const value = String(val(s, field) ?? "");
  const set = (v: string) => s.set(field as never, v as never);
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      {rows ? (
        <textarea {...inputProps(id, error)} rows={rows} value={value} onChange={(e) => set(e.target.value)} className="input py-2" />
      ) : (
        <input {...inputProps(id, error)} type={type} inputMode={inputMode} autoComplete={autoComplete ?? "off"} spellCheck={type === "text"} value={value} onChange={(e) => set(e.target.value)} />
      )}
    </Field>
  );
}

function NumberField({ s, field, label, hint, min, max }: { s: Loose; field: string; label: ReactNode; hint?: ReactNode; min: number; max: number }) {
  const id = `f-${field}`;
  const error = s.errors[field];
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <input
        {...inputProps(id, error)}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={Number(val(s, field))}
        onChange={(e) => s.set(field as never, (e.target.value === "" ? 0 : Math.trunc(Number(e.target.value))) as never)}
        className="input max-w-[10rem] tabular-nums"
      />
    </Field>
  );
}

export function ContactScreen() {
  const s = useSection("contact");
  // Show saved numbers the way people write them; the server stores +267…
  const phoneHint = "A Botswana number like 71 234 567";
  return (
    <div className="flex flex-col gap-10">
      <ScreenHead title="Contact details" intro="Shown on the Contact page and in the footer. Leave a box empty to hide that line." />
      <div className="flex max-w-[40rem] flex-col gap-6">
        <Text s={s} field="businessName" label="Business name" />
        <PhoneField s={s} field="phone" label="Phone" hint={phoneHint} />
        <PhoneField s={s} field="phone2" label="Second phone" hint={phoneHint} />
        <PhoneField s={s} field="whatsapp" label="WhatsApp number" hint={phoneHint} />
        <Text s={s} field="email" label="Email" type="email" inputMode="email" />
        <Text s={s} field="address" label="Address" rows={3} />
        <Text s={s} field="mapUrl" label="Map link" type="url" inputMode="url" hint="Paste the Share link from Google Maps (starts with https://)" />
        <Text s={s} field="hours" label="Opening hours" rows={3} hint="One line per day or group of days" />
      </div>
      <SaveBar s={s} label="Contact details" />
    </div>
  );
}

function PhoneField({ s, field, label, hint }: { s: Section<"contact">; field: "phone" | "phone2" | "whatsapp"; label: string; hint: string }) {
  const id = `f-${field}`;
  const error = s.errors[field];
  const raw = s.draft[field];
  const shown = raw.startsWith("+267") && raw === s.saved[field] ? formatPhone(raw) : raw;
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <input {...inputProps(id, error)} type="tel" inputMode="tel" autoComplete="off" value={shown} onChange={(e) => s.set(field, e.target.value)} />
    </Field>
  );
}

export function SocialScreen() {
  const s = useSection("social");
  return (
    <div className="flex flex-col gap-10">
      <ScreenHead title="Social links" intro="Links in the footer. Leave a box empty to leave that network out." />
      <div className="flex max-w-[40rem] flex-col gap-6">
        {(Object.keys(SOCIAL_NETWORKS) as (keyof typeof SOCIAL_NETWORKS)[]).map((k) => (
          <Text key={k} s={s} field={k} label={SOCIAL_NETWORKS[k]} type="url" inputMode="url" hint="The full address, starting https://" />
        ))}
      </div>
      <SaveBar s={s} label="Social links" />
    </div>
  );
}

export function AnnouncementScreen() {
  const s = useSection("announcement");
  const id = useId();
  const a = s.draft;
  return (
    <div className="flex flex-col gap-10">
      <ScreenHead title="Announcement bar" intro="A one-line notice across the top of every page, for things like holiday hours." />
      <div className="flex max-w-[40rem] flex-col gap-6">
        <Toggle checked={a.show} onChange={(v) => s.set("show", v)}>
          Show the announcement
        </Toggle>
        <Text s={s} field="text" label="Text" hint="Under 160 characters" />
        <Text s={s} field="link" label="Link (optional)" hint="A site path like /p/advertise, or https://" />
        <fieldset>
          <legend className="label mb-2">Colour</legend>
          <div className="segments">
            {(["primary", "dark"] as const).map((t) => (
              <label key={t}>
                <input type="radio" name={`${id}-tone`} checked={a.tone === t} onChange={() => s.set("tone", t)} />
                <span>{t === "primary" ? "Brand colour" : "Dark"}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {a.text && (
          <div aria-hidden className={`px-4 py-2 text-center text-sm ${a.tone === "dark" ? "bg-night text-night-ink" : "bg-field text-field-ink"}`}>
            {a.text}
          </div>
        )}
      </div>
      <SaveBar s={s} label="Announcement bar" />
    </div>
  );
}

export function SeoScreen() {
  const s = useSection("seo");
  return (
    <div className="flex flex-col gap-10">
      <ScreenHead title="SEO" intro="How the site appears in Google and when a link is shared." />
      <div className="flex max-w-[40rem] flex-col gap-6">
        <Text s={s} field="siteName" label="Site name" />
        <Text s={s} field="titleTemplate" label="Page title pattern" hint="{page} becomes each page's name, e.g. Toyota Hilux | Cars Francistown" />
        <Text s={s} field="description" label="Default description" rows={3} hint="One or two sentences, under 160 characters reads best in Google" />
        <ImageSlot
          label="Share image"
          hint="Shown when a page without its own photo is shared on WhatsApp or Facebook. 1200 by 630 pixels works best."
          kind="og"
          accept="image/jpeg,image/png,image/webp"
          previewClass="h-24"
          value={s.draft.ogImage}
          onChange={(k) => s.set("ogImage", k)}
          prepare={(f) => shrinkPhoto(f, 1200)}
          error={s.errors.ogImage}
        />
        <Text s={s} field="gscVerification" label="Google Search Console code" hint='From the HTML tag method: only the part inside content="…"' />
        <Text s={s} field="analyticsToken" label="Cloudflare Web Analytics token" hint="The 32-character token from the Web Analytics snippet" />
      </div>
      <SaveBar s={s} label="SEO" />
    </div>
  );
}

export function ChatScreen() {
  const s = useSection("chat");
  const faq = s.draft.faq;
  const id = useId();
  const setFaq = (next: typeof faq) => s.set("faq", next);
  const status = useChatStatus();
  return (
    <div className="flex flex-col gap-10">
      <ScreenHead title="AI chat" intro="The chat assistant on the public site. It answers from live adverts and the questions and answers below." />
      <div className="flex max-w-[44rem] flex-col gap-6">
        {!status.ready && (
          <p role="status" className="border-l-4 border-ink bg-paper-2 px-4 py-3">
            Add an AI service key first. Until then the chat stays hidden on the site, even when switched on.
          </p>
        )}
        <p className="text-sm text-muted tabular-nums">
          Messages today: {status.today} of {s.draft.dailyCap}
        </p>
        <AiKeyPanel />
        <Toggle checked={s.draft.enabled} onChange={(v) => s.set("enabled", v)}>
          Show the chat on the site
        </Toggle>
        <Text s={s} field="assistantName" label="Assistant name" />
        <Text s={s} field="welcome" label="Welcome message" rows={2} />
        <NumberField s={s} field="dailyCap" label="Most chat messages a day" hint="Keeps costs in check. When it's reached, the chat says to call or WhatsApp instead. 0 stops the chat." min={0} max={20000} />
        <Text s={s} field="instructions" label="Extra instructions (optional)" rows={4} hint="For example: always mention we're open on Saturdays" />

        <fieldset>
          <legend className="font-medium">Questions and answers</legend>
          <p className="mt-1 text-sm text-muted">Common questions the assistant should answer the same way every time.</p>
          <ol className="mt-4 flex flex-col border-t border-rule">
            {faq.map((item, i) => (
              <li key={i} className="flex flex-col gap-3 border-b border-rule py-4 sm:flex-row sm:items-start">
                <MoveButtons i={i} n={faq.length} onMove={(a, b) => setFaq(move(faq, a, b))} label={`question ${i + 1}`} />
                <div className="flex flex-1 flex-col gap-3">
                  <Field id={`${id}-q${i}`} label="Question" error={s.errors[`faq.${i}.q`]}>
                    <input {...inputProps(`${id}-q${i}`, s.errors[`faq.${i}.q`])} value={item.q} onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                  </Field>
                  <Field id={`${id}-a${i}`} label="Answer" error={s.errors[`faq.${i}.a`]}>
                    <textarea {...inputProps(`${id}-a${i}`, s.errors[`faq.${i}.a`])} rows={3} value={item.a} onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} className="input py-2" />
                  </Field>
                </div>
                <button type="button" className="grid size-11 place-items-center" aria-label={`Remove question ${i + 1}`} onClick={() => setFaq(faq.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4" strokeWidth={1.75} aria-hidden />
                </button>
              </li>
            ))}
          </ol>
          {faq.length < 60 && (
            <button type="button" className="btn btn-line btn-sm mt-4" onClick={() => setFaq([...faq, { q: "", a: "" }])}>
              <Plus className="size-4" strokeWidth={1.75} aria-hidden />
              Add a question
            </button>
          )}
        </fieldset>
      </div>
      <SaveBar s={s} label="AI chat" />
    </div>
  );
}

export function SystemScreen() {
  const s = useSection("system");
  return (
    <div className="flex flex-col gap-10">
      <ScreenHead title="System" intro="How long adverts run and what staff may do." />
      <div className="flex max-w-[40rem] flex-col gap-6">
        <NumberField s={s} field="advertDays" label="Advert duration, in days" hint="New and renewed adverts run this long" min={1} max={365} />
        <NumberField s={s} field="graceDays" label="Days in the expired bin" hint="After this, expired adverts and their photos are deleted for good" min={1} max={90} />
        <NumberField s={s} field="expiringSoonDays" label="Expiring soon, in days" hint="Adverts this close to their end are flagged on the dashboard" min={0} max={60} />
        <NumberField s={s} field="maxPhotos" label="Most photos per advert" min={1} max={30} />
        <Toggle checked={s.draft.staffCanAddBrands} onChange={(v) => s.set("staffCanAddBrands", v)}>
          Staff can add brands and models
        </Toggle>
      </div>
      <SaveBar s={s} label="System" />
    </div>
  );
}
