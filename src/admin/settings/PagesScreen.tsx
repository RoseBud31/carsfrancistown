// Content pages at /p/:slug (brief 7.2): a list, and an editor with a
// Markdown preview drawn by the same renderer the public site uses.
import { useEffect, useId, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { formatDateTime, slugify } from "../../shared/format";
import { Markdown } from "../../public-site/components/Markdown";
import { api, ApiError } from "../api";
import { Field, Modal, inputProps } from "../ui";
import { ScreenHead, Toggle } from "./shared";

type PageItem = { slug: string; title: string; is_published: number; updated_at: number };
type PageFull = { slug: string; title: string; body: string; meta_title: string; meta_description: string; is_published: boolean; updated_at: number };

export function PagesScreen() {
  const [items, setItems] = useState<PageItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ items: PageItem[] }>("/pages")
      .then((r) => setItems(r.items))
      .catch((e: ApiError) => setError(e.message));
  }, []);
  return (
    <div className="flex flex-col gap-10">
      <ScreenHead title="Pages" intro="About, Advertise, Terms, Privacy and any other page. Each lives at carsfrancistown.com/p/ and its address." />
      <Link to="/admin/settings/pages/new" className="btn btn-ink w-fit">
        New page
      </Link>
      {error && <p role="alert" className="text-error">{error}</p>}
      {items && (
        <ul className="border-t border-rule">
          {items.map((p) => (
            <li key={p.slug} className="border-b border-rule">
              <Link to={`/admin/settings/pages/${p.slug}`} className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:bg-paper-2">
                <span>
                  <span className="block font-medium">{p.title}</span>
                  <span className="block text-sm text-muted">/p/{p.slug}</span>
                </span>
                <span className="text-sm text-muted">
                  {p.is_published ? "Published" : "Draft"}, changed {formatDateTime(p.updated_at)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const EMPTY: PageFull = { slug: "", title: "", body: "", meta_title: "", meta_description: "", is_published: true, updated_at: 0 };

export function PageEditor() {
  const { slug: param } = useParams();
  const isNew = !param;
  const navigate = useNavigate();
  const id = useId();
  const [saved, setSaved] = useState<PageFull | null>(isNew ? EMPTY : null);
  const [v, setV] = useState<PageFull>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);

  useEffect(() => {
    if (isNew) return;
    api<{ item: PageFull }>(`/pages/${encodeURIComponent(param!)}`)
      .then((r) => {
        setSaved(r.item);
        setV(r.item);
      })
      .catch((e: ApiError) => setErrors({ _: e.message }));
  }, [param, isNew]);

  const dirty = saved !== null && JSON.stringify(v) !== JSON.stringify(saved);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!saved) return errors._ ? <p role="alert" className="text-error">{errors._}</p> : <p className="text-muted">Loading</p>;

  const set = <K extends keyof PageFull>(k: K, val: PageFull[K]) => {
    setV((x) => ({ ...x, [k]: val }));
    setStatus("");
  };
  const f = (k: string) => `${id}-${k}`;

  const save = async () => {
    setBusy(true);
    setErrors({});
    const body = { title: v.title, body: v.body, meta_title: v.meta_title, meta_description: v.meta_description, is_published: v.is_published };
    try {
      if (isNew) {
        const r = await api<{ slug: string }>("/pages", { method: "POST", body: { ...body, slug: v.slug } });
        setSaved(v);
        navigate(`/admin/settings/pages/${r.slug}`, { replace: true });
      } else {
        await api(`/pages/${encodeURIComponent(param!)}`, { method: "PUT", body });
        setSaved(v);
        setStatus("Saved. It shows on the site from the next page load.");
      }
    } catch (e) {
      const ae = e as ApiError;
      setErrors(ae.fields ?? { _: ae.message });
      const first = ae.fields && Object.keys(ae.fields)[0];
      if (first) document.getElementById(f(first))?.focus();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setConfirmDelete(false);
    setBusy(true);
    try {
      await api(`/pages/${encodeURIComponent(param!)}`, { method: "DELETE" });
      navigate("/admin/settings/pages", { replace: true });
    } catch (e) {
      setErrors({ _: (e as ApiError).message });
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <header>
        <Link to="/admin/settings/pages" className="link text-sm">
          Pages
        </Link>
        <h1 className="mt-3 text-display-s leading-none">{isNew ? "New page" : saved.title}</h1>
        {!isNew && (
          <p className="mt-3 text-sm text-muted">
            <a href={`/p/${saved.slug}`} target="_blank" rel="noopener" className="link">
              carsfrancistown.com/p/{saved.slug}
            </a>
          </p>
        )}
      </header>

      <div className="flex max-w-[48rem] flex-col gap-6">
        <Field id={f("title")} label="Title" error={errors.title}>
          <input
            {...inputProps(f("title"), errors.title)}
            value={v.title}
            onChange={(e) => {
              set("title", e.target.value);
              if (isNew && !slugTouched) set("slug", slugify(e.target.value).slice(0, 60));
            }}
          />
        </Field>
        {isNew && (
          <Field id={f("slug")} label="Web address" error={errors.slug} hint={`carsfrancistown.com/p/${v.slug || "…"}. It can't be changed later.`}>
            <input
              {...inputProps(f("slug"), errors.slug)}
              value={v.slug}
              spellCheck={false}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value.toLowerCase());
              }}
            />
          </Field>
        )}

        <div>
          <div className="flex items-end justify-between gap-4">
            <label htmlFor={f("body")} className="label">
              Page text
            </label>
            <div className="segments" role="group" aria-label="Editor view">
              {(["write", "preview"] as const).map((t) => (
                <label key={t}>
                  <input type="radio" name={f("tab")} checked={tab === t} onChange={() => setTab(t)} />
                  <span>{t === "write" ? "Write" : "Preview"}</span>
                </label>
              ))}
            </div>
          </div>
          {tab === "write" ? (
            <>
              <textarea
                {...inputProps(f("body"), errors.body)}
                rows={18}
                value={v.body}
                onChange={(e) => set("body", e.target.value)}
                className="input mt-3 border border-rule p-3 font-mono text-sm leading-relaxed"
              />
              <p className="mt-2 text-sm text-muted">
                Leave a blank line between paragraphs. # Heading, ## Smaller heading, - list item, **bold**, [link text](https://…).
              </p>
            </>
          ) : (
            <div className="mt-3 min-h-[18rem] border border-rule p-4 sm:p-6">
              <h2 className="text-display-s leading-none">{v.title || "Untitled"}</h2>
              <Markdown source={v.body} className="mt-6" />
            </div>
          )}
          <p id={`${f("body")}-err`} className="field-error">
            {errors.body}
          </p>
        </div>

        <details className="fold">
          <summary className="cursor-pointer font-medium">Search and sharing (optional)</summary>
          <div className="flex flex-col gap-6 pt-2 pb-4">
            <Field id={f("meta_title")} label="Search title" error={errors.meta_title} hint="Shown in Google instead of the title. Under 70 characters.">
              <input {...inputProps(f("meta_title"), errors.meta_title)} value={v.meta_title} onChange={(e) => set("meta_title", e.target.value)} />
            </Field>
            <Field id={f("meta_description")} label="Search description" error={errors.meta_description} hint="Under 160 characters.">
              <textarea {...inputProps(f("meta_description"), errors.meta_description)} rows={3} value={v.meta_description} onChange={(e) => set("meta_description", e.target.value)} className="input py-2" />
            </Field>
          </div>
        </details>

        <Toggle checked={v.is_published} onChange={(val) => set("is_published", val)}>
          Published (visible on the site)
        </Toggle>
      </div>

      <div className="sticky bottom-0 z-(--z-sticky) -mx-4 border-t border-rule bg-paper px-4 py-3 sm:mx-0 sm:px-0">
        {errors._ && (
          <p role="alert" className="mb-3 text-sm text-error">
            {errors._}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className="btn btn-ink" onClick={save} disabled={busy || (!dirty && !isNew)} aria-busy={busy}>
            {busy ? "Saving" : isNew ? "Create page" : "Save changes"}
          </button>
          {!isNew && (
            <button type="button" className="link flex h-11 items-center text-error" onClick={() => setConfirmDelete(true)} disabled={busy}>
              Delete page
            </button>
          )}
          <p role="status" className="text-sm text-muted">
            {status || (dirty && !isNew ? "Unsaved changes" : "")}
          </p>
        </div>
      </div>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this page?">
        <p>
          /p/{saved.slug} stops working straight away, and links to it show the page-not-found message. This can't be undone. To hide it for now, untick
          Published instead.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn btn-ink" onClick={remove}>
            Delete page
          </button>
          <button type="button" className="btn btn-line" onClick={() => setConfirmDelete(false)} autoFocus>
            Keep it
          </button>
        </div>
      </Modal>
    </div>
  );
}
