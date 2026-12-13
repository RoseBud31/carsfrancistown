// /p/:slug content pages (About, Advertise, Terms, Privacy) and /contact.
import { Link, useParams } from "react-router";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { formatDate } from "../../shared/format";
import { formatPhone, normalizePhone, telHref, whatsappHref } from "../../shared/phone";
import { site } from "../site";
import type { ContentPage as Page } from "../../shared/types";
import { useApi } from "../lib/api";
import { settings } from "../site";
import { useTitle } from "../lib/page";
import { contentPageApi } from "../../shared/page-data";
import { Markdown } from "../components/Markdown";
import { LoadErrorPage, NotFoundPage } from "./NotFoundPage";

const C = site.contact;

export function ContentPage() {
  const { slug = "" } = useParams();
  const state = useApi<Page>(contentPageApi(slug));
  useTitle(state.status === "ok" ? (state.data.meta_title || state.data.title) : state.status === "error" ? "" : null);

  if (state.status === "loading") {
    return (
      <div className="wrap pt-6 lg:pt-10" aria-busy="true">
        <div className="h-12 w-2/3 bg-paper-2" />
        <div className="mt-8 h-4 w-full max-w-[65ch] bg-paper-2" />
        <div className="mt-3 h-4 w-5/6 max-w-[55ch] bg-paper-2" />
      </div>
    );
  }
  if (state.status === "error") return state.code === 404 ? <NotFoundPage /> : <LoadErrorPage code={state.code} />;
  const p = state.data;
  return (
    <article className="wrap pt-6 pb-(--section-gap-s) lg:pt-10">
      <h1 className="max-w-[18ch] text-display-s leading-none">{p.title}</h1>
      <Markdown source={p.body} className="lead mt-8" />
      {p.slug === "advertise" && (
        <Link to="/contact" className="btn btn-ink mt-10">
          {C.heading}
        </Link>
      )}
      <p className="mt-12 text-sm text-muted">Updated {formatDate(p.updated_at)}</p>
    </article>
  );
}

export function ContactPage() {
  useTitle(C.heading);
  // Contact details come with the page (settings), so there's nothing to load.
  const c = settings.contact;
  const phone = normalizePhone(c.phone);
  const phone2 = normalizePhone(c.phone2);
  const wa = normalizePhone(c.whatsapp);
  const mapUrl = /^https:\/\//.test(c.mapUrl) ? c.mapUrl : "";
  const has = phone || phone2 || wa || c.email || c.address || c.hours;

  return (
    <div className="wrap pt-6 pb-(--section-gap-s) lg:pt-10">
      <div className="grid gap-x-8 gap-y-10 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <h1 className="text-display-s leading-none">{C.heading}</h1>
          <p className="lead mt-4 max-w-[40ch]">{C.body}</p>
        </div>
        <div className="lg:col-span-5 lg:col-start-8">
          {!has ? (
            <p className="text-lg">{C.none}</p>
          ) : (
            <>
              {c.businessName && <p className="font-display text-title font-bold tracking-[-0.02em]">{c.businessName}</p>}
              {(phone || wa) && (
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {phone && (
                    <a href={telHref(phone)} className={`btn btn-ink ${wa ? "" : "col-span-2"}`}>
                      <Phone className="size-[18px]" strokeWidth={1.75} aria-hidden />
                      {site.labels.call}
                    </a>
                  )}
                  {wa && (
                    <a href={whatsappHref(wa, C.whatsappMessage)} target="_blank" rel="noopener" className={`btn btn-yellow ${phone ? "" : "col-span-2"}`}>
                      <MessageCircle className="size-[18px]" strokeWidth={1.75} aria-hidden />
                      {site.labels.whatsapp}
                    </a>
                  )}
                </div>
              )}
              <dl className="mt-8 border-t border-rule">
                {phone && <Row label={C.phone} value={<a href={telHref(phone)} className="link tabular-nums">{formatPhone(phone)}</a>} />}
                {phone2 && <Row label={C.phone} value={<a href={telHref(phone2)} className="link tabular-nums">{formatPhone(phone2)}</a>} />}
                {wa && wa !== phone && <Row label={C.whatsapp} value={<span className="tabular-nums">{formatPhone(wa)}</span>} />}
                {c.email && (
                  <Row
                    label={C.email}
                    value={
                      <a href={`mailto:${c.email}`} className="link break-all">
                        <Mail className="size-4" strokeWidth={1.75} aria-hidden />
                        {c.email}
                      </a>
                    }
                  />
                )}
                {c.address && (
                  <Row
                    label={C.address}
                    value={
                      <>
                        <span className="whitespace-pre-line">{c.address}</span>
                        {mapUrl && (
                          <a href={mapUrl} target="_blank" rel="noopener" className="link mt-1 flex w-fit">
                            {C.map}
                          </a>
                        )}
                      </>
                    }
                  />
                )}
                {c.hours && <Row label={C.hours} value={<span className="whitespace-pre-line">{c.hours}</span>} />}
              </dl>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-4 border-b border-rule py-4">
      <dt className="text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
