// Site text and content (brief 7.2): header menu, home page (hero, sections
// and their order), footer, the WhatsApp message, and every other label on
// the public site. Each string's default is shown under its box.
import { useId, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { HOME_SECTIONS, type HomeSection, type SiteText } from "../../shared/site-defaults";
import { Field, inputProps } from "../ui";
import { ImageSlot, MoveButtons, SaveBar, ScreenHead, Toggle, move, shrinkPhoto, useSection, type Section } from "./shared";

type S = Section<"text">;

const SECTION_NAMES: Record<HomeSection, string> = {
  vehicles: "Latest cars",
  recent: "Recently viewed (only shows once someone has viewed adverts)",
  rentals: "Cars to rent",
  services: "Mechanics, towing and more",
  dealers: "Local dealers",
  advertise: "Advertise with us",
};

/** Immutable set at a path like ["home", "sections", "vehicles", "title"]. */
function setIn<T>(obj: T, path: (string | number)[], value: unknown): T {
  if (!path.length) return value as T;
  const [head, ...rest] = path;
  const copy = (Array.isArray(obj) ? [...obj] : { ...obj }) as Record<string | number, unknown>;
  copy[head] = setIn(copy[head], rest, value);
  return copy as T;
}
function getIn(obj: unknown, path: (string | number)[]): unknown {
  return path.reduce<unknown>((o, k) => (o as Record<string | number, unknown> | undefined)?.[k], obj);
}

export function TextScreen() {
  const s = useSection("text");
  const put = (path: (string | number)[], value: unknown) => s.setDraft((d) => setIn(d, path, value));
  return (
    <div className="flex flex-col gap-12">
      <ScreenHead title="Site text" intro="Words on the public site. Change any of them; the default is shown under each box so you can always go back." />
      <NavEditor s={s} put={put} />
      <HomeEditor s={s} put={put} />
      <FooterEditor s={s} put={put} />
      <Group title="WhatsApp message on adverts" open>
        <TextField s={s} put={put} path={["whatsappTemplate"]} label="Message" hint="Keep {title} and {stock}: they become the advert's title and stock number." />
      </Group>
      <Group title="Contact page">
        <Generic s={s} put={put} path={["contact"]} />
      </Group>
      <Group title="Buttons and labels">
        <Generic s={s} put={put} path={["labels"]} />
      </Group>
      <Group title="Advert list pages">
        <Generic s={s} put={put} path={["lists"]} />
      </Group>
      <Group title="Dealer pages">
        <Generic s={s} put={put} path={["dealers"]} />
      </Group>
      <Group title="Saved adverts page">
        <Generic s={s} put={put} path={["saved"]} />
      </Group>
      <Group title="Ended adverts and missing pages">
        <Generic s={s} put={put} path={["gone"]} />
        <Generic s={s} put={put} path={["notFound"]} />
      </Group>
      <Group title="Search engines and link previews">
        <p className="text-muted">Titles and descriptions Google and WhatsApp show. The site name is added to every title by the title template in SEO settings.</p>
        <TextField s={s} put={put} path={["meta", "homeTitle"]} label="Home page title" />
        <TextField s={s} put={put} path={["meta", "listTitle"]} label="List page title" hint="{heading} is the list's heading, e.g. Cars for sale" />
        <TextField s={s} put={put} path={["meta", "listDescription"]} label="List page description" hint="{heading} is the list's heading" />
        <TextField s={s} put={put} path={["meta", "vehicleTitle"]} label="Car for sale title" hint="{title} is the advert's title" />
        <TextField s={s} put={put} path={["meta", "rentalTitle"]} label="Rental title" hint="{title} is the advert's title" />
        <TextField s={s} put={put} path={["meta", "otherTitle"]} label="Service and parts title" hint="{title} is the advert's title" />
        <TextField
          s={s}
          put={put}
          path={["meta", "advertDescription"]}
          label="Advert description"
          hint="{summary} is the title, price and key details; {dealer} the dealer; {stock} the stock number"
        />
        <TextField s={s} put={put} path={["meta", "dealersTitle"]} label="Dealers page title" />
        <TextField s={s} put={put} path={["meta", "dealerTitle"]} label="Dealer page title" hint="{name} is the dealer's name" />
        <TextField
          s={s}
          put={put}
          path={["meta", "dealerDescription"]}
          label="Dealer page description"
          hint="Used when the dealer has no About text. {name} is the dealer's name, {type} what they do"
        />
      </Group>
      <Group title="Name">
        <TextField s={s} put={put} path={["brand", "name"]} label="Business name" />
        <TextField s={s} put={put} path={["brand", "wordmark", 0]} label="Text logo, first line" hint="Shown when there's no logo image" />
        <TextField s={s} put={put} path={["brand", "wordmark", 1]} label="Text logo, second line" />
      </Group>
      <SaveBar s={s} label="Site text" />
    </div>
  );
}

type Put = (path: (string | number)[], value: unknown) => void;

function Group({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="fold" open={open}>
      <summary className="cursor-pointer text-2xl leading-none">
        {title}
        <Plus className="fold-icon size-5 shrink-0" strokeWidth={1.75} aria-hidden />
      </summary>
      <div className="flex flex-col gap-5 pt-2 pb-8">{children}</div>
    </details>
  );
}

const human = (k: string) =>
  k
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\b(\d+)\b/g, "$1");

function TextField({ s, put, path, label, hint }: { s: S; put: Put; path: (string | number)[]; label: ReactNode; hint?: ReactNode }) {
  const id = `t-${path.join("-")}`;
  const key = path.join(".");
  const value = String(getIn(s.draft, path) ?? "");
  const def = String(getIn(s.defaults, path) ?? "");
  const long = def.length > 80;
  const error = s.errors[key];
  const changed = value !== def;
  return (
    <Field
      id={id}
      label={label}
      error={error}
      hint={
        <>
          {hint && <span className="block">{hint}</span>}
          {changed && (
            <span className="block">
              Default: {def}{" "}
              <button type="button" className="link" onClick={() => put(path, def)}>
                Use the default
              </button>
            </span>
          )}
        </>
      }
    >
      {long ? (
        <textarea {...inputProps(id, error)} rows={3} value={value} onChange={(e) => put(path, e.target.value)} className="input py-2" />
      ) : (
        <input {...inputProps(id, error)} type="text" value={value} onChange={(e) => put(path, e.target.value)} />
      )}
    </Field>
  );
}

/** Every string under a path, as text boxes. */
function Generic({ s, put, path }: { s: S; put: Put; path: (string | number)[] }) {
  const node = getIn(s.defaults, path);
  if (typeof node === "string") return <TextField s={s} put={put} path={path} label={human(String(path[path.length - 1]))} />;
  if (!node || typeof node !== "object" || Array.isArray(node)) return null;
  const entries = Object.entries(node as Record<string, unknown>);
  const isPlural = entries.length === 2 && "one" in node && "other" in node;
  if (isPlural) {
    const name = human(String(path[path.length - 1]));
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField s={s} put={put} path={[...path, "one"]} label={`${name}, for one`} />
        <TextField s={s} put={put} path={[...path, "other"]} label={`${name}, for more`} hint="{n} is the number" />
      </div>
    );
  }
  return (
    <>
      {entries.map(([k, v]) =>
        typeof v === "string" ? (
          <TextField key={k} s={s} put={put} path={[...path, k]} label={human(k)} />
        ) : (
          <fieldset key={k} className="flex flex-col gap-5 border-l-2 border-rule pl-4">
            {!(Object.keys(v as object).length === 2 && "one" in (v as object)) && <legend className="mb-3 font-medium">{human(k)}</legend>}
            <Generic s={s} put={put} path={[...path, k]} />
          </fieldset>
        ),
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

function NavEditor({ s, put }: { s: S; put: Put }) {
  const id = useId();
  const nav = s.draft.nav;
  const set = (next: SiteText["nav"]) => put(["nav"], next);
  return (
    <Group title="Header menu" open>
      <p className="text-sm text-muted">The links across the top of every page. Hide one to take it out of the menu without losing it.</p>
      <ol className="flex flex-col border-t border-rule">
        {nav.map((item, i) => (
          <li key={i} className="flex flex-col gap-3 border-b border-rule py-4 sm:flex-row sm:items-start">
            <MoveButtons i={i} n={nav.length} onMove={(a, b) => set(move(nav, a, b))} label={item.label || "link"} />
            <div className="grid flex-1 gap-3 sm:grid-cols-2">
              <Field id={`${id}-l${i}`} label="Label" error={s.errors[`nav.${i}.label`]}>
                <input {...inputProps(`${id}-l${i}`, s.errors[`nav.${i}.label`])} value={item.label} onChange={(e) => put(["nav", i, "label"], e.target.value)} />
              </Field>
              <Field id={`${id}-t${i}`} label="Goes to" error={s.errors[`nav.${i}.to`]} hint="A site path like /rentals, or https://">
                <input {...inputProps(`${id}-t${i}`, s.errors[`nav.${i}.to`])} value={item.to} spellCheck={false} onChange={(e) => put(["nav", i, "to"], e.target.value)} />
              </Field>
            </div>
            <div className="flex items-center gap-3 sm:pt-6">
              <Toggle checked={item.show} onChange={(v) => put(["nav", i, "show"], v)}>
                Show
              </Toggle>
              <button type="button" className="grid size-11 place-items-center" aria-label={`Remove ${item.label || "link"}`} onClick={() => set(nav.filter((_, j) => j !== i))} disabled={nav.length === 1}>
                <Trash2 className="size-4" strokeWidth={1.75} aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ol>
      {nav.length < 10 && (
        <button type="button" className="btn btn-line btn-sm w-fit" onClick={() => set([...nav, { to: "/", label: "", show: true }])}>
          <Plus className="size-4" strokeWidth={1.75} aria-hidden />
          Add a link
        </button>
      )}
    </Group>
  );
}

function HomeEditor({ s, put }: { s: S; put: Put }) {
  const layout = s.draft.home.layout;
  // Older saved layouts may miss a section added later: show every section once.
  const full = [...layout, ...HOME_SECTIONS.filter((id) => !layout.some((l) => l.id === id)).map((id) => ({ id, show: false }))];
  return (
    <Group title="Home page" open>
      <TextField s={s} put={put} path={["home", "heroHeading"]} label="Hero heading" hint="Seven words or fewer reads best on a phone" />
      <TextField s={s} put={put} path={["home", "heroSub"]} label="Hero sentence" />
      <ImageSlot
        label="Hero photo (optional)"
        hint="Shown in the hero when no adverts are featured. A wide photo, at least 1600 pixels across."
        kind="hero"
        accept="image/jpeg,image/png,image/webp"
        previewClass="h-24"
        value={s.draft.home.heroImage}
        onChange={(k) => put(["home", "heroImage"], k)}
        prepare={(f) => shrinkPhoto(f, 2000)}
        error={s.errors["home.heroImage"]}
      />
      <TextField s={s} put={put} path={["home", "searchLabel"]} label="Search box label" />
      <TextField s={s} put={put} path={["home", "searchPlaceholder"]} label="Search box example text" />
      <TextField s={s} put={put} path={["home", "searchButton"]} label="Search button" />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-medium">Sections, in order</legend>
        <ol className="flex flex-col border-t border-rule">
          {full.map((item, i) => (
            <li key={item.id} className="flex min-h-14 items-center gap-3 border-b border-rule py-1">
              <MoveButtons i={i} n={full.length} onMove={(a, b) => put(["home", "layout"], move(full, a, b))} label={SECTION_NAMES[item.id as HomeSection]} />
              <span className={`flex-1 ${item.show ? "" : "text-muted line-through"}`}>{SECTION_NAMES[item.id as HomeSection]}</span>
              <Toggle checked={item.show} onChange={(v) => put(["home", "layout"], full.map((x, j) => (j === i ? { ...x, show: v } : x)))}>
                Show
              </Toggle>
            </li>
          ))}
        </ol>
      </fieldset>

      <fieldset className="flex flex-col gap-5 border-l-2 border-rule pl-4">
        <legend className="mb-3 font-medium">Section titles</legend>
        <Generic s={s} put={put} path={["home", "sections"]} />
      </fieldset>
      <fieldset className="flex flex-col gap-5 border-l-2 border-rule pl-4">
        <legend className="mb-3 font-medium">Quick links under the hero</legend>
        <Generic s={s} put={put} path={["home", "quickLinks"]} />
      </fieldset>
      <fieldset className="flex flex-col gap-5 border-l-2 border-rule pl-4">
        <legend className="mb-3 font-medium">Advertise block</legend>
        <TextField s={s} put={put} path={["home", "advertise", "heading"]} label="Heading" />
        <TextField s={s} put={put} path={["home", "advertise", "body"]} label="Text" />
        <TextField s={s} put={put} path={["home", "advertise", "button"]} label="Button" />
        <TextField s={s} put={put} path={["home", "advertise", "href"]} label="Button goes to" hint="A site path like /p/advertise, or https://" />
      </fieldset>
    </Group>
  );
}

function FooterEditor({ s, put }: { s: S; put: Put }) {
  const id = useId();
  const links = s.draft.footer.links;
  const set = (next: SiteText["footer"]["links"]) => put(["footer", "links"], next);
  return (
    <Group title="Footer">
      <TextField s={s} put={put} path={["footer", "about"]} label="About text" />
      <fieldset>
        <legend className="mb-2 font-medium">Links</legend>
        <ol className="flex flex-col border-t border-rule">
          {links.map((item, i) => (
            <li key={i} className="flex flex-col gap-3 border-b border-rule py-4 sm:flex-row sm:items-start">
              <MoveButtons i={i} n={links.length} onMove={(a, b) => set(move(links, a, b))} label={item.label || "link"} />
              <div className="grid flex-1 gap-3 sm:grid-cols-2">
                <Field id={`${id}-l${i}`} label="Label" error={s.errors[`footer.links.${i}.label`]}>
                  <input {...inputProps(`${id}-l${i}`, s.errors[`footer.links.${i}.label`])} value={item.label} onChange={(e) => put(["footer", "links", i, "label"], e.target.value)} />
                </Field>
                <Field id={`${id}-t${i}`} label="Goes to" error={s.errors[`footer.links.${i}.to`]}>
                  <input {...inputProps(`${id}-t${i}`, s.errors[`footer.links.${i}.to`])} value={item.to} spellCheck={false} onChange={(e) => put(["footer", "links", i, "to"], e.target.value)} />
                </Field>
              </div>
              <button type="button" className="grid size-11 place-items-center sm:mt-6" aria-label={`Remove ${item.label || "link"}`} onClick={() => set(links.filter((_, j) => j !== i))}>
                <Trash2 className="size-4" strokeWidth={1.75} aria-hidden />
              </button>
            </li>
          ))}
        </ol>
        {links.length < 12 && (
          <button type="button" className="btn btn-line btn-sm mt-4 w-fit" onClick={() => set([...links, { to: "/", label: "" }])}>
            <Plus className="size-4" strokeWidth={1.75} aria-hidden />
            Add a link
          </button>
        )}
      </fieldset>
      <TextField s={s} put={put} path={["footer", "copyright"]} label="Copyright line" hint="The year is added in front automatically" />
    </Group>
  );
}
