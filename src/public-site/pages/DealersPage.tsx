// /dealers (all active dealers, filterable by type) and /dealers/:slug.
import { Link, useParams, useSearchParams } from "react-router";
import { DEALER_TYPES, DEALER_TYPE_LABELS, LISTING_TYPE_PATH, LISTING_TYPES, type DealerType } from "../../shared/constants";
import { imgSrc } from "../../shared/img";
import { plural } from "../../shared/site-defaults";
import { site } from "../site";
import type { DealerGone, DealerPageData, DealerSummary } from "../../shared/types";
import { useApi } from "../lib/api";
import { useTitle } from "../lib/page";
import { dealerTitle, dealersTitle } from "../../shared/seo";
import { dealerApi, dealersApi } from "../../shared/page-data";
import { CARD_GRID, ListingCard, ListingCardSkeleton } from "../components/ListingCard";
import { ContactList } from "../components/ContactButtons";
import { LoadErrorPage, NotFoundPage } from "./NotFoundPage";

const D = site.dealers;
const L = site.labels;

const TYPE_PLURALS: Record<DealerType, string> = {
  car_dealer: "Car dealers",
  rental_company: "Car hire",
  service_provider: "Services",
  parts_seller: "Engines & parts",
};

export function DealersPage() {
  useTitle(dealersTitle(site));
  const [params, setParams] = useSearchParams();
  const raw = params.get("type");
  const type = (DEALER_TYPES as readonly string[]).includes(raw ?? "") ? (raw as DealerType) : null;
  const state = useApi<{ items: DealerSummary[] }>(dealersApi(type));

  return (
    <div className="wrap pt-6 pb-(--section-gap-s) lg:pt-10">
      <h1 className="text-display-s leading-none">{D.heading}</h1>

      <nav aria-label="Dealer type" className="no-scrollbar mt-6 -mx-(--gutter) overflow-x-auto px-(--gutter)">
        <ul className="flex gap-2">
          {[null, ...DEALER_TYPES].map((t) => (
            <li key={t ?? "all"}>
              <button
                type="button"
                className="chip whitespace-nowrap"
                aria-pressed={type === t}
                onClick={() => setParams(t ? { type: t } : {}, { replace: true })}
              >
                {t ? TYPE_PLURALS[t] : D.all}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-8">
        {state.status === "loading" ? (
          <ul aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="border-t border-rule py-5">
                <div className="h-8 w-2/3 bg-paper-2" />
                <div className="mt-2 h-5 w-1/3 bg-paper-2" />
              </li>
            ))}
          </ul>
        ) : state.status === "error" ? (
          <p className="text-lg">{L.loadError}</p>
        ) : state.data.items.length === 0 ? (
          <p className="text-lg">{D.empty}</p>
        ) : (
          <ul>
            {state.data.items.map((d) => (
              <li key={d.slug} className="border-t border-rule">
                <Link to={`/dealers/${d.slug}`} className="group grid gap-x-8 gap-y-1 py-5 lg:grid-cols-12 lg:items-baseline">
                  <span className="font-display text-2xl leading-[1.05] font-bold tracking-[-0.03em] decoration-[3px] underline-offset-[0.15em] group-hover:underline sm:text-3xl lg:col-span-7">
                    {d.name}
                  </span>
                  <span className="flex flex-wrap gap-x-4 text-muted lg:col-span-5">
                    <span>{DEALER_TYPE_LABELS[d.type]}</span>
                    {d.location && <span>{d.location}</span>}
                    <span className="tabular-nums">{plural(L.activeAdverts, d.active_count)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function DealerPage() {
  const { slug = "" } = useParams();
  const state = useApi<DealerPageData>(dealerApi(slug));
  useTitle(state.status === "ok" ? dealerTitle(site, state.data.dealer.name) : state.status === "error" ? "" : null);

  if (state.status === "loading") return <DealerSkeleton />;
  if (state.status === "error") {
    if (state.code === 410) return <DealerGonePage gone={state.data as DealerGone} />;
    return state.code === 404 ? <NotFoundPage /> : <LoadErrorPage code={state.code} />;
  }

  const { dealer: d, items } = state.data;
  // Group adverts by kind when a dealer has more than one (e.g. sales and hire).
  const groups = LISTING_TYPES.map((t) => ({ type: t, items: items.filter((i) => i.type === t) })).filter((g) => g.items.length);

  return (
    <div className="wrap pt-6 pb-(--section-gap-s) lg:pt-10">
      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {d.logo_key && (
            <img src={imgSrc(d.logo_key)} alt="" width={160} height={80} className="mb-6 h-16 w-auto max-w-40 object-contain object-left" />
          )}
          <p className="text-muted">{DEALER_TYPE_LABELS[d.type]}</p>
          <h1 className="mt-1 max-w-[18ch] text-display-s leading-none">{d.name}</h1>
          {(d.address || d.location) && <p className="lead mt-4">{d.address || d.location}</p>}
          {d.about && <p className="mt-6 max-w-[60ch] whitespace-pre-line">{d.about}</p>}
        </div>
        {d.contacts.length > 0 && (
          <section aria-label={L.contactDealer} className="rounded-(--radius-card) bg-paper-2 p-5 sm:p-6 lg:col-span-5 lg:self-start">
            <ContactList contacts={d.contacts} message={D.whatsappTemplate} />
          </section>
        )}
      </div>

      <section aria-labelledby="dealer-ads" className="mt-(--section-gap-s)">
        <h2 id="dealer-ads" className="text-2xl leading-none">
          {D.advertsHeading} <span className="text-muted tabular-nums">({items.length})</span>
        </h2>
        {items.length === 0 ? (
          <p className="mt-6 text-lg">{D.noAdverts}</p>
        ) : groups.length === 1 ? (
          <div className={`${CARD_GRID} mt-8`}>
            {items.map((it) => (
              <ListingCard key={it.stock_number} item={it} />
            ))}
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.type} aria-labelledby={`g-${g.type}`} className="mt-10">
              <h3 id={`g-${g.type}`} className="mb-6 flex items-baseline justify-between gap-4 text-title">
                {site.lists[g.type].heading}
                <Link to={`/${LISTING_TYPE_PATH[g.type]}?dealer=${d.slug}`} className="link font-body text-sm font-medium">
                  See all {g.items.length}
                </Link>
              </h3>
              <div className={CARD_GRID}>
                {g.items.map((it) => (
                  <ListingCard key={it.stock_number} item={it} />
                ))}
              </div>
            </section>
          ))
        )}
      </section>
    </div>
  );
}

function DealerGonePage({ gone }: { gone: DealerGone }) {
  return (
    <div className="wrap py-(--section-gap-s)">
      <p className="text-muted">{gone.name}</p>
      <h1 className="mt-2 max-w-[18ch] text-display-s leading-none">{D.goneHeading}</h1>
      <p className="lead mt-4 max-w-[40ch]">{D.goneBody}</p>
      <Link to="/dealers" className="btn btn-ink mt-8">
        {D.heading}
      </Link>
    </div>
  );
}

function DealerSkeleton() {
  return (
    <div className="wrap pt-6 lg:pt-10" aria-busy="true">
      <div className="h-5 w-24 bg-paper-2" />
      <div className="mt-2 h-12 w-2/3 bg-paper-2" />
      <div className={`${CARD_GRID} mt-16`}>
        {[0, 1, 2, 3].map((i) => (
          <ListingCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
