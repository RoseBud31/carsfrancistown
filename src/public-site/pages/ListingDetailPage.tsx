// Advert detail page. Order follows the client's spec (brief 3.3):
// stock number, photos, brand/model, price, listed date, dealer and numbers,
// key details, features, description.
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ChevronLeft, ChevronRight, Share2, Check } from "lucide-react";
import type { ListingDetail, ListingGone, ListingPhoto } from "../../shared/types";
import {
  CONDITIONS, DRIVES, DRIVING_SIDES, FUELS, LISTING_TYPE_PATH, SERVICE_HISTORIES, TRANSMISSIONS, optionLabel,
} from "../../shared/constants";
import { formatEngine, formatMileage } from "../../shared/format";
import { imgSrc, photoSrcSet } from "../../shared/img";
import { pageTitle } from "../lib/page";
import { site, advertMessage } from "../site";
import { useApi } from "../lib/api";
import { recent } from "../lib/stock-list";
import { listedText, priceText } from "../lib/listing";
import { StockTag } from "../components/Wordmark";
import { ListingCard } from "../components/ListingCard";
import { ContactList, ContactNumbers, StickyContactBar } from "../components/ContactButtons";
import { SaveButton } from "../components/SaveButton";
import { SearchBox } from "../components/SearchBox";
import { LoadErrorPage, NotFoundPage } from "./NotFoundPage";
import { advertTitle } from "../../shared/seo";
import { listingApi } from "../../shared/page-data";

const L = site.labels;

/** Counts one view per advert per visit, for the Owner's reports. */
function countView(stock: string) {
  const key = `cf-viewed:${stock}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    /* private mode: count it anyway */
  }
  void fetch(`/api/public/views/${encodeURIComponent(stock)}`, { method: "POST", keepalive: true }).catch(() => {});
}

export function ListingDetailPage() {
  const { stock = "" } = useParams();
  const state = useApi<ListingDetail>(listingApi(stock));

  useEffect(() => {
    if (state.status !== "ok") return;
    document.title = pageTitle(advertTitle(site, state.data));
    recent.add(state.data.stock_number);
    countView(state.data.stock_number);
  }, [state]);

  if (state.status === "loading") return <DetailSkeleton />;
  if (state.status === "error") {
    if (state.code === 410) return <GonePage gone={state.data as ListingGone} />;
    return state.code === 404 ? <NotFoundPage /> : <LoadErrorPage code={state.code} />;
  }

  return <ListingDetailView it={state.data} />;
}

/**
 * The advert itself. The dashboard's preview renders this same component with
 * the form's data, so staff see exactly what the site will show.
 */
export function ListingDetailView({ it, preview = false }: { it: ListingDetail; preview?: boolean }) {
  const listed = listedText(it.published_at, it.renewed_at);
  const price = priceText(it);
  const message = advertMessage(it.title, it.stock_number);

  return (
    <div className="wrap pt-2 pb-12 lg:pt-6 lg:pb-0">
      <div className="flex items-center justify-between gap-3">
        <StockTag stock={it.stock_number} large />
        {!preview && (
          <div className="-mr-2 flex items-center">
            <SaveButton stock={it.stock_number} title={it.title} withText className="link flex h-11 items-center gap-2 px-2 font-medium" />
            <ShareButton title={it.title} />
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-x-8 lg:grid-cols-12">
        <div className="mx-[calc(-1*var(--gutter))] sm:mx-0 lg:col-span-7">
          <Gallery photos={it.photos} />
        </div>

        <aside className="mt-6 lg:sticky lg:top-6 lg:col-span-5 lg:row-span-4 lg:mt-0 lg:self-start">
          <h1 className="max-w-[22ch] text-display-s leading-none">{it.title}</h1>
          {it.variant && <p className="lead mt-3 text-muted">{it.variant}</p>}
          {(it.type === "service" || it.type === "parts_offer") && it.service_category && <p className="lead mt-3 text-muted">{it.service_category}</p>}

          {price && <p className="figure-xl mt-6 text-price">{price}</p>}
          <p className="mt-3 text-sm text-muted">
            <time dateTime={new Date(it.renewed_at ?? it.published_at).toISOString()}>
              {listed.label} {listed.date}
            </time>
            {listed.relative !== listed.date && <span> ({listed.relative})</span>}
          </p>

          {it.type === "service" && (it.available_24_7 === 1 || it.area_served) && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              {it.available_24_7 === 1 && <span className="px-2 py-0.5 font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">{L.available247}</span>}
              {it.area_served && <span>{it.area_served}</span>}
            </div>
          )}

          <section aria-labelledby="dealer-heading" className="mt-8 rounded-(--radius-card) bg-paper-2 p-5 sm:p-6">
            <h2 id="dealer-heading" className="visually-hidden">
              {L.contactDealer}
            </h2>
            {preview ? (
              <span className="font-display text-title font-bold tracking-[-0.02em]">{it.dealer.name}</span>
            ) : (
              <Link to={`/dealers/${it.dealer.slug}`} className="link inline-flex min-h-11 items-center font-display text-title font-bold tracking-[-0.02em]">
                {it.dealer.name}
              </Link>
            )}
            {it.dealer.location && <p className="mt-1 text-muted">{it.dealer.location}</p>}
            {/* Small screens: numbers only; the sticky bar below carries the buttons. */}
            <ContactNumbers contacts={it.contacts} message={message} className="mt-3 lg:hidden" />
            <ContactList contacts={it.contacts} message={message} className="mt-5 hidden lg:flex" />
          </section>
        </aside>

        <KeyDetails it={it} />
        <Features groups={it.features} />
        {(it.description || it.extra_notes) && (
          <section aria-labelledby="desc-heading" className="mt-14 lg:col-span-7">
            <h2 id="desc-heading" className="text-2xl leading-none">
              {it.type === "vehicle_sale" ? L.description : L.details}
            </h2>
            {it.description && <p className="mt-4 max-w-[65ch] whitespace-pre-line">{it.description}</p>}
            {it.extra_notes && <p className="mt-4 max-w-[65ch] whitespace-pre-line">{it.extra_notes}</p>}
          </section>
        )}
      </div>

      <StickyContactBar contacts={it.contacts} message={message} />
    </div>
  );
}

// ---------------------------------------------------------------------------

function Gallery({ photos }: { photos: ListingPhoto[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const go = (i: number) => {
    const el = ref.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  if (!photos.length) return <div className="aspect-4/3 bg-paper-2" />;

  return (
    <div>
      <div className="relative">
        <div
          ref={ref}
          onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          className="no-scrollbar flex aspect-4/3 snap-x snap-mandatory overflow-x-auto bg-paper-2 sm:rounded-(--radius-card)"
          aria-label="Photos"
          tabIndex={0}
        >
          {photos.map((p, i) => (
            <img
              key={p.full}
              src={imgSrc(p.full)}
              srcSet={photoSrcSet(p)}
              sizes="(min-width: 1024px) 760px, 100vw"
              width={p.width}
              height={p.height}
              alt={`Photo ${i + 1} of ${photos.length}`}
              loading={i === 0 ? "eager" : "lazy"}
              fetchPriority={i === 0 ? "high" : undefined}
              decoding={i === 0 ? "auto" : "async"}
              className="size-full shrink-0 snap-center object-cover"
            />
          ))}
        </div>

        {photos.length > 1 && (
          <>
            <span className="pointer-events-none absolute right-0 bottom-0 bg-ink px-3 py-2 text-sm font-medium text-paper tabular-nums">
              {index + 1} / {photos.length}
            </span>
            <button
              type="button"
              onClick={() => go(Math.max(0, index - 1))}
              disabled={index === 0}
              aria-label="Previous photo"
              className="btn btn-ink absolute top-1/2 left-0 hidden size-11 min-h-0 -translate-y-1/2 p-0 disabled:opacity-0 sm:inline-flex"
            >
              <ChevronLeft className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => go(Math.min(photos.length - 1, index + 1))}
              disabled={index === photos.length - 1}
              aria-label="Next photo"
              className="btn btn-ink absolute top-1/2 right-0 hidden size-11 min-h-0 -translate-y-1/2 p-0 disabled:opacity-0 sm:inline-flex"
            >
              <ChevronRight className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
          </>
        )}
      </div>

      {photos.length > 1 && (
        <div className="no-scrollbar mt-2 hidden gap-2 overflow-x-auto sm:flex">
          {photos.map((p, i) => (
            <button
              key={p.thumb}
              type="button"
              onClick={() => go(i)}
              aria-label={`Show photo ${i + 1}`}
              aria-current={i === index}
              className={`relative w-24 shrink-0 transition-opacity duration-(--dur-short) ${
                i === index ? "after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:bg-accent" : "opacity-60 hover:opacity-100"
              }`}
            >
              <img src={imgSrc(p.thumb)} width={96} height={72} alt="" loading="lazy" decoding="async" className="aspect-4/3 w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Key details as a two-column table of hairline rows. */
function KeyDetails({ it }: { it: ListingDetail }) {
  const specs: { label: string; value: string }[] = [];
  const add = (label: string, value: string | number | null | undefined) => {
    if (value !== null && value !== undefined && value !== "") specs.push({ label, value: String(value) });
  };
  add("Year", it.year);
  add("Mileage", it.mileage_km != null ? formatMileage(it.mileage_km) : null);
  add("Body type", it.body_type);
  add("Transmission", optionLabel(TRANSMISSIONS, it.transmission));
  add("Fuel", optionLabel(FUELS, it.fuel));
  add("Drive", optionLabel(DRIVES, it.drive));
  add("Engine", it.engine_cc ? `${formatEngine(it.engine_cc)} (${it.engine_cc.toLocaleString("en-US")} cc)` : null);
  add("Colour", it.colour);
  add("Condition", optionLabel(CONDITIONS, it.condition));
  add("Steering", optionLabel(DRIVING_SIDES, it.driving_side));
  add("Previous owners", it.previous_owners);
  add("Service history", optionLabel(SERVICE_HISTORIES, it.service_history));

  if (!specs.length) return null;
  return (
    <section aria-labelledby="specs-heading" className="mt-14 lg:col-span-7">
      <h2 id="specs-heading" className="text-2xl leading-none">
        {L.keyDetails}
      </h2>
      <dl className="mt-5 grid border-t border-rule sm:grid-cols-2 sm:gap-x-8">
        {specs.map((s) => (
          <div key={s.label} className="flex items-baseline justify-between gap-4 border-b border-rule py-3">
            <dt className="text-muted">{s.label}</dt>
            <dd className="text-right font-medium">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Features({ groups }: { groups: ListingDetail["features"] }) {
  if (!groups.length) return null;
  return (
    <section aria-labelledby="features-heading" className="mt-14 lg:col-span-7">
      <h2 id="features-heading" className="text-2xl leading-none">
        {L.features}
      </h2>
      <div className="mt-5 grid gap-8 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.group}>
            <h3 className="font-body text-md font-medium tracking-normal text-muted">{g.group}</h3>
            <ul className="mt-3 flex flex-col gap-2">
              {g.features.map((f) => (
                <li key={f} className="flex items-center gap-3">
                  <span className="size-2 shrink-0 bg-accent" aria-hidden />
                  {f}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        /* cancelled */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <button type="button" onClick={share} className="link flex h-11 items-center gap-2 px-2 font-medium" aria-live="polite">
      {copied ? <Check className="size-4" strokeWidth={1.75} aria-hidden /> : <Share2 className="size-4" strokeWidth={1.75} aria-hidden />}
      {copied ? L.linkCopied : L.share}
    </button>
  );
}

function GonePage({ gone }: { gone: ListingGone }) {
  const g = site.gone;
  const navigate = useNavigate();
  const path = `/${LISTING_TYPE_PATH[gone.type]}`;
  const list = site.lists[gone.type];
  return (
    <div className="wrap py-(--section-gap-s)">
      <StockTag stock={gone.stock_number} large />
      <h1 className="mt-6 max-w-[16ch] text-display-s leading-none">{g.heading}</h1>
      <p className="lead mt-4 max-w-[40ch]">
        {gone.title}. {g.body}
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link to={`/dealers/${gone.dealer.slug}`} className="btn btn-ink">
          {gone.dealer.name}
        </Link>
        <Link to={path} className="link flex h-11 items-center font-medium">
          {L.seeSimilar}
        </Link>
      </div>
      <SearchBox
        className="mt-10 max-w-[32rem]"
        label={list.searchLabel}
        placeholder={list.searchPlaceholder}
        visibleLabel
        onSearch={(q) => navigate(q ? `${path}?q=${encodeURIComponent(q)}` : path)}
      />
      {gone.similar.length > 0 && (
        <section aria-labelledby="similar-heading" className="mt-(--section-gap-s)">
          <h2 id="similar-heading" className="text-2xl leading-none">
            {g.similarHeading}
          </h2>
          <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-8 lg:grid-cols-4">
            {gone.similar.map((it) => (
              <li key={it.stock_number} className="min-w-0">
                <ListingCard item={it} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="wrap pt-2 lg:pt-6" aria-busy="true">
      <div className="h-8 w-28 bg-paper-2" />
      <div className="mt-4 grid gap-x-8 lg:grid-cols-12">
        <div className="mx-[calc(-1*var(--gutter))] aspect-4/3 bg-paper-2 sm:mx-0 lg:col-span-7" />
        <div className="mt-6 flex flex-col gap-3 lg:col-span-5 lg:mt-0">
          <div className="h-10 w-3/4 bg-paper-2" />
          <div className="h-12 w-1/2 bg-paper-2" />
          <div className="mt-6 h-56 bg-paper-2" />
        </div>
      </div>
    </div>
  );
}
