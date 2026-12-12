import { Fragment, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import type { CardsByStock, DealerSummary, HeroSlides, ListingCardData, SectionCounts } from "../../shared/types";
import { DEALER_TYPE_LABELS, LISTING_TYPE_PATH, type ListingType } from "../../shared/constants";
import { HOME_SECTIONS, plural, type HomeSection } from "../../shared/site-defaults";
import { site } from "../site";
import { useApi, type FetchState } from "../lib/api";
import { listingHref } from "../lib/listing";
import { CARD_GRID, ListingCard, ListingCardSkeleton } from "../components/ListingCard";
import { HeroSlideshow } from "../components/HeroSlideshow";
import { recent } from "../lib/stock-list";
import { useTitle } from "../lib/page";
import { homeTitle } from "../../shared/seo";
import { HOME_API } from "../../shared/page-data";

const H = site.home;
type Items = { items: ListingCardData[] };

export function HomePage() {
  // Sections in the Owner's order; hidden ones don't load their data.
  const layout = H.layout.filter((l) => l.show && (HOME_SECTIONS as readonly string[]).includes(l.id));
  const on = (id: HomeSection) => layout.some((l) => l.id === id);
  const vehicles = useApi<Items>(on("vehicles") ? HOME_API.vehicles : null);
  const rentals = useApi<Items>(on("rentals") ? HOME_API.rentals : null);
  const services = useApi<Items>(on("services") ? HOME_API.services : null);
  const counts = useApi<SectionCounts>(HOME_API.counts);
  const dealers = useApi<{ items: DealerSummary[] }>(on("dealers") ? HOME_API.dealers : null);
  const slides = useApi<HeroSlides>(HOME_API.featured);
  useTitle(homeTitle(site));

  const sections: Record<HomeSection, () => ReactNode> = {
    vehicles: () => (
      <section aria-labelledby="latest-heading" className="wrap pt-(--section-gap-s)">
        <SectionHead id="latest-heading" title={H.sections.vehicles.title} link={H.sections.vehicles.link} to="/vehicles" />
        <CardGrid state={vehicles} count={8} />
      </section>
    ),
    recent: () => <RecentlyViewed />,
    rentals: () => (
      <section aria-labelledby="rentals-heading" className="mt-(--section-gap-s) bg-paper-2 py-(--section-gap-s)">
        <div className="wrap">
          <SectionHead id="rentals-heading" title={H.sections.rentals.title} link={H.sections.rentals.link} to="/rentals" />
          <CardGrid state={rentals} count={4} />
        </div>
      </section>
    ),
    services: () => <Services state={services} />,
    dealers: () => (
      <section aria-labelledby="dealers-heading" className="wrap pt-(--section-gap-s)">
        <SectionHead id="dealers-heading" title={H.sections.dealers.title} link={H.sections.dealers.link} to="/dealers" />
        {dealers.status === "ok" && <DealerIndex items={dealers.data.items} />}
      </section>
    ),
    advertise: () => <Advertise />,
  };

  return (
    <>
      <Hero counts={counts.status === "ok" ? counts.data : null} slides={slides} />
      {layout.map((l) => (
        <Fragment key={l.id}>{sections[l.id as HomeSection]()}</Fragment>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Hero: the headline crosses from paper onto the yellow field, which holds the
// slideshow of featured adverts. The four sections and their live counts sit
// under the search.

function Hero({ counts, slides }: { counts: SectionCounts | null; slides: FetchState<HeroSlides> }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    navigate(term ? `/vehicles?q=${encodeURIComponent(term)}` : "/vehicles");
  };

  return (
    <section aria-labelledby="hero-heading" className="relative lg:-mt-20 lg:pt-20">
      <div aria-hidden className="field hero-field-x absolute inset-y-0 right-0 hidden lg:block" />

      <div className="wrap relative grid grid-cols-1 gap-x-8 pt-6 lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr] lg:pt-12 lg:pb-12">
        <h1 id="hero-heading" className="poster max-w-[11ch] lg:col-span-7 lg:text-[clamp(3.5rem,4.4vw,5.5rem)]">
          {H.heroHeading}
        </h1>

        <div className="mt-5 lg:col-span-6 lg:row-start-2 lg:mt-8 lg:self-start">
          <p className="lead max-w-[30ch]">{H.heroSub}</p>
          <form role="search" onSubmit={submit} className="mt-6 flex max-w-[32rem] items-end gap-3">
            <label htmlFor="hero-search" className="visually-hidden">
              {H.searchLabel}
            </label>
            <input
              id="hero-search"
              name="q"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={H.searchPlaceholder}
              className="h-[52px] min-w-0 flex-1 border-0 border-b border-muted bg-transparent px-0 text-lg placeholder:text-muted focus-visible:outline-offset-[-2px]"
            />
            <button type="submit" className="btn btn-ink shrink-0">
              {H.searchButton}
            </button>
          </form>
        </div>

        <div className="field mx-[calc(-1*var(--gutter))] mt-8 px-(--gutter) pt-6 pb-4 lg:col-span-5 lg:col-start-8 lg:row-span-3 lg:row-start-1 lg:mx-0 lg:mt-0 lg:self-center lg:bg-transparent lg:p-0 lg:pl-8">
          <HeroSlideshow state={slides} fallbackImage={H.heroImage} />
        </div>

        <nav aria-label="Sections" className="mt-10 lg:col-span-7 lg:row-start-3 lg:mt-12 lg:self-start">
          <ul className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
            {(Object.keys(H.quickLinks) as ListingType[]).map((type) => (
              <li key={type}>
                <Link to={`/${LISTING_TYPE_PATH[type]}`} className="group block">
                  <span className={`figure-xl block text-[clamp(2.25rem,2.4vw+1rem,3.5rem)] ${counts ? "" : "invisible"}`}>
                    {counts ? counts[type] : "0"}
                  </span>
                  <span className="mt-1 block font-medium underline-offset-[0.3em] group-hover:underline">{H.quickLinks[type].label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

function SectionHead({ id, title, link, to }: { id: string; title: string; link: string; to: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 lg:mb-10">
      <h2 id={id} className="max-w-[18ch]">
        {title}
      </h2>
      <Link to={to} className="link flex h-11 items-center font-medium">
        {link}
      </Link>
    </div>
  );
}

function CardGrid({ state, count }: { state: FetchState<Items>; count: number }) {
  let body: ReactNode;
  if (state.status === "loading") body = Array.from({ length: count }, (_, i) => <ListingCardSkeleton key={i} />);
  else if (state.status === "error" || state.data.items.length === 0) return <p className="text-muted">{site.labels.emptyList}</p>;
  else body = state.data.items.map((it) => <ListingCard key={it.stock_number} item={it} />);

  return <div className={CARD_GRID}>{body}</div>;
}

/** The last adverts this visitor opened, from this browser's history. Hidden when there are none. */
function RecentlyViewed() {
  const list = recent.use();
  const [initial] = useState(() => recent.get().slice(0, 8));
  const state = useApi<CardsByStock>(initial.length ? `/api/public/cards?stocks=${[...initial].sort().join(",")}` : null);
  if (!initial.length || state.status !== "ok") return null;
  const order = new Map(list.map((s, i) => [s, i]));
  const items = state.data.items.filter((i) => order.has(i.stock_number)).sort((a, b) => order.get(a.stock_number)! - order.get(b.stock_number)!);
  if (!items.length) return null;
  return (
    <section aria-labelledby="recent-heading" className="pt-(--section-gap-s)">
      <h2 id="recent-heading" className="wrap mb-6 text-2xl leading-none">
        {site.labels.recentlyViewed}
      </h2>
      <div className="mx-auto max-w-(--container)">
        <ul className="rail no-scrollbar auto-cols-[44%] pb-2 sm:auto-cols-[30%] lg:auto-cols-[calc((100%-3*var(--gap-columns)-2*var(--gutter))/4)]">
          {items.map((it) => (
            <li key={it.stock_number} className="min-w-0">
              <ListingCard item={it} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Services on the night field: a plain index, one row per advert, no photos. */
function Services({ state }: { state: FetchState<Items> }) {
  const s = H.sections.services;
  return (
    <section aria-labelledby="services-heading" className="night mt-(--section-gap-s) py-(--section-gap-s)">
      <div className="wrap">
        <SectionHead id="services-heading" title={s.title} link={s.link} to="/services" />
        {state.status === "ok" && state.data.items.length > 0 && (
          <ul className="grid lg:grid-cols-2 lg:gap-x-8">
            {state.data.items.map((it) => (
              <li key={it.stock_number} className="group relative border-t border-night-2 py-5">
                <div className="flex items-start justify-between gap-4">
                  <h3 className="text-title">
                    <Link
                      to={listingHref(it.type, it.stock_number)}
                      className="decoration-2 underline-offset-[0.2em] outline-none group-hover:underline after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
                    >
                      {it.title}
                    </Link>
                  </h3>
                  {it.available_24_7 === 1 && (
                    <span className="shrink-0 bg-accent px-2 py-0.5 text-sm font-medium text-accent-ink">{site.labels.available247}</span>
                  )}
                </div>
                <p className="mt-2 flex flex-wrap gap-x-4 text-night-muted">
                  {it.service_category && <span>{it.service_category}</span>}
                  <span>{it.dealer_name}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Dealers as an index: names at display size, what they sell and how many adverts beneath. */
function DealerIndex({ items }: { items: DealerSummary[] }) {
  return (
    <ul>
      {items.map((d) => (
        <li key={d.slug}>
          <Link
            to={`/dealers/${d.slug}`}
            className="group grid gap-x-8 gap-y-1 py-4 lg:grid-cols-12 lg:items-baseline"
          >
            <span className="font-display text-2xl leading-[1.05] font-bold tracking-[-0.03em] decoration-[3px] underline-offset-[0.15em] group-hover:underline sm:text-3xl lg:col-span-7">
              {d.name}
            </span>
            <span className="flex flex-wrap gap-x-4 text-muted lg:col-span-5">
              <span>{DEALER_TYPE_LABELS[d.type]}</span>
              {d.location && <span>{d.location}</span>}
              <span className="tabular-nums">{plural(site.labels.activeAdverts, d.active_count)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Advertise() {
  const a = H.advertise;
  return (
    <section aria-labelledby="advertise-heading" className="field mt-(--section-gap-s) py-(--section-gap-s)">
      <div className="wrap grid gap-x-8 gap-y-6 lg:grid-cols-12">
        <h2 id="advertise-heading" className="max-w-[16ch] lg:col-span-7">
          {a.heading}
        </h2>
        <div className="lg:col-span-4 lg:col-start-9 lg:self-end">
          <p className="max-w-[40ch]">{a.body}</p>
          <Link to={a.href} className="btn btn-ink mt-6">
            {a.button}
          </Link>
        </div>
      </div>
    </section>
  );
}
