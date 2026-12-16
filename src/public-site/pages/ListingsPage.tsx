// /vehicles, /rentals, /services, /parts: search, filters, sort and "Load more".
// Filters live in the URL, so every result list has a real, shareable address,
// and "Load more" links to ?page=N for crawlers while appending for people.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { SlidersHorizontal, X } from "lucide-react";
import type { ListingType } from "../../shared/constants";
import { LISTING_TYPE_PATH } from "../../shared/constants";
import { SORTS, SORTS_BY_TYPE, filtersToQuery, readFilters, type Facets, type Filters, type Sort } from "../../shared/search";
import { plural } from "../../shared/site-defaults";
import { site } from "../site";
import type { ListingCardData, SearchResult } from "../../shared/types";
import { getJson, useApi } from "../lib/api";
import { useTitle } from "../lib/page";
import { listTitle } from "../../shared/seo";
import { facetsApi, listPages, searchApi } from "../../shared/page-data";
import { CARD_GRID, ListingCard, ListingCardSkeleton } from "../components/ListingCard";
import { FilterForm, activeChips, countActive } from "../components/Filters";
import { SearchBox } from "../components/SearchBox";

const L = site.labels;
// Three columns beside the filter sidebar.
const LIST_GRID = CARD_GRID.replace("lg:grid-cols-4", "lg:grid-cols-3");

type Loaded = {
  key: string;
  start: number;
  last: number;
  items: ListingCardData[];
  total: number;
  status: "loading" | "more" | "ok" | "error";
  code?: number;
};

export function ListingsPage({ type }: { type: ListingType }) {
  const t = site.lists[type];
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const filters = useMemo(() => readFilters(params, type), [params, type]);
  const page = filters.page ?? 1;
  const key = filtersToQuery({ ...filters, page: undefined });
  const base = `/${LISTING_TYPE_PATH[type]}`;

  const facetState = useApi<Facets>(facetsApi(type));
  const facets = facetState.status === "ok" ? facetState.data : null;
  // Services and engines & parts open on their categories: /parts?cat=engines.
  const categories = facets?.categories ?? [];
  const category = filters.cat ? categories.find((c) => c.value === filters.cat)?.label : undefined;
  const heading = category ?? t.heading;
  useTitle(listTitle(site, type, category));

  const [res, setRes] = useState<Loaded>({ key: "", start: page, last: page, items: [], total: 0, status: "loading" });
  const [retry, setRetry] = useState(0);
  const firstNew = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    const append = res.key === key && res.status === "ok" && page === res.last + 1;
    if (res.key === key && res.status === "ok" && page >= res.start && page <= res.last) return;
    setRes((r) => (append ? { ...r, status: "more" } : { key, start: page, last: page, items: [], total: r.key === key ? r.total : 0, status: "loading" }));
    // A fresh list (first visit, Back from an advert, new filters) loads every
    // page up to the one in the URL, so the visitor finds their place again.
    const pages = append ? [page] : listPages(page);
    const from = pages[0];
    Promise.all(pages.map((p) => getJson<SearchResult>(searchApi(type, filters, p))))
      .then((all) => {
        if (!alive) return;
        const items = all.flatMap((d) => d.items);
        const total = all[all.length - 1].total;
        if (append) firstNew.current = res.items.length;
        setRes((r) => ({
          key,
          start: append ? r.start : from,
          last: page,
          items: append ? [...r.items, ...items] : items,
          total,
          status: "ok",
        }));
      })
      .catch((e: { code?: number }) => alive && setRes((r) => ({ ...r, key, status: "error", code: e.code })));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, page, type, retry]);

  // After "Load more", move focus to the first new advert so keyboard and
  // screen reader users carry on from where the list grew.
  useEffect(() => {
    if (res.status !== "ok" || firstNew.current == null) return;
    const i = firstNew.current;
    firstNew.current = null;
    document.querySelectorAll<HTMLAnchorElement>("#results article h3 a")[i]?.focus({ preventScroll: true });
  }, [res]);

  const update = (patch: Filters) => {
    const next = { ...filters, ...patch, page: undefined };
    setParams(new URLSearchParams(filtersToQuery(next).slice(1)), { replace: true });
  };
  const clear = () => setParams(new URLSearchParams(filtersToQuery({ q: filters.q, sort: filters.sort, cat: catIsPage ? filters.cat : undefined }).slice(1)), { replace: true });

  // With category tabs showing, the chosen category is the page, not a filter chip.
  const catIsPage = categories.length > 1 && Boolean(category);
  const active = countActive(filters) - (catIsPage ? 1 : 0);
  const chips = activeChips(type, filters, facets).filter((c) => !(catIsPage && c.key === "cat"));
  const sorts = SORTS_BY_TYPE[type];
  const [sheetOpen, setSheetOpen] = useState(false);
  const loading = res.status === "loading";
  const shown = res.items.length;
  const hasMore = res.status !== "loading" && (res.start - 1) * 24 + shown < res.total;

  return (
    <div className="wrap pt-6 pb-(--section-gap-s) lg:pt-10">
      <div className="grid gap-x-8 gap-y-4 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-5">
          <h1 className="text-display-s leading-none">{heading}</h1>
          <p className="mt-2 text-muted tabular-nums" aria-live="polite">
            {loading && res.total === 0 ? " " : plural(L.resultCount, res.total)}
          </p>
        </div>
        <SearchBox
          className="lg:col-span-7"
          label={t.searchLabel}
          placeholder={t.searchPlaceholder}
          initial={filters.q ?? ""}
          onSearch={(q) => update({ q: q || undefined })}
        />
      </div>

      {categories.length > 1 && (
        <nav className="-mx-4 mt-6 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0" aria-label={L.categories}>
          <ul className="flex w-max gap-1.5">
            <li>
              <Link to={base} className="chip" aria-current={!filters.cat ? "page" : undefined}>
                {L.allCategories}
              </Link>
            </li>
            {categories.map((c) => (
              <li key={c.value}>
                <Link to={`${base}?cat=${encodeURIComponent(c.value)}`} className="chip" aria-current={filters.cat === c.value ? "page" : undefined}>
                  {c.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* Mobile: filters button and sort, side by side. */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:hidden">
        <button type="button" className="btn btn-line btn-sm" onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
          <SlidersHorizontal className="size-[18px]" strokeWidth={1.75} aria-hidden />
          {L.filters}
          {active > 0 && <span className="tabular-nums">({active})</span>}
        </button>
        {sorts.length > 1 ? <SortSelect id="sort-m" sorts={sorts} value={filters.sort} onChange={(sort) => update({ sort })} hideLabel /> : <span />}
      </div>

      <div className="mt-6 grid gap-x-8 lg:mt-10 lg:grid-cols-12">
        <aside className="hidden lg:col-span-3 lg:block" aria-label={L.filters}>
          <div className="sticky top-6">
            {sorts.length > 1 && <SortSelect id="sort-d" sorts={sorts} value={filters.sort} onChange={(sort) => update({ sort })} />}
            <div className={sorts.length > 1 ? "mt-6" : ""}>
              {facets ? <FilterForm type={type} filters={filters} facets={facets} onChange={update} idPrefix="d" /> : <FilterSkeleton />}
            </div>
          </div>
        </aside>

        <section className="lg:col-span-9" aria-labelledby="results-heading" id="results">
          <h2 id="results-heading" className="visually-hidden">
            {heading}
          </h2>
          {chips.length > 0 && (
            <ul className="mb-6 flex flex-wrap gap-2" aria-label="Active filters">
              {chips.map((c) => (
                <li key={c.key}>
                  <button type="button" className="chip" onClick={() => update(c.remove)} aria-label={`Remove filter: ${c.text}`}>
                    {c.text}
                    <X className="size-4" strokeWidth={1.75} aria-hidden />
                  </button>
                </li>
              ))}
              <li>
                <button type="button" className="link h-10 text-sm" onClick={clear}>
                  {L.clearFilters}
                </button>
              </li>
            </ul>
          )}

          {res.start > 1 && !loading && (
            <Link to={`${base}${filtersToQuery({ ...filters, page: undefined })}`} className="link mb-6 flex h-11 w-fit items-center font-medium">
              {L.earlierResults}
            </Link>
          )}

          {res.status === "error" ? (
            <div className="py-10">
              <p className="text-lg">{res.code === 429 ? L.rateLimited : L.loadError}</p>
              <button type="button" className="btn btn-ink mt-6" onClick={() => setRetry((n) => n + 1)}>
                {L.tryAgain}
              </button>
            </div>
          ) : loading ? (
            <div className={`${LIST_GRID}`}>
              {Array.from({ length: 6 }, (_, i) => (
                <ListingCardSkeleton key={i} />
              ))}
            </div>
          ) : shown === 0 ? (
            <div className="py-10">
              <p className="text-lg">{active || filters.q ? t.empty : L.emptyList}</p>
              {(active > 0 || filters.q) && (
                <button type="button" className="btn btn-ink mt-6" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                  {L.clearFilters}
                </button>
              )}
            </div>
          ) : (
            <div className={`${LIST_GRID}`}>
              {res.items.map((it, i) => (
                <ListingCard key={it.stock_number} item={it} priority={i < 2 && res.start === 1} />
              ))}
            </div>
          )}

          {hasMore && (
            <div className="mt-12 flex flex-col items-start gap-3">
              <p className="text-sm text-muted tabular-nums">
                Showing {((res.start - 1) * 24 + shown).toLocaleString("en-US")} of {res.total.toLocaleString("en-US")}
              </p>
              <Link
                to={`${base}${filtersToQuery({ ...filters, page: res.last + 1 })}`}
                className="btn btn-ink"
                aria-disabled={res.status === "more"}
                onClick={(e) => {
                  e.preventDefault();
                  if (res.status === "more") return;
                  navigate(`${base}${filtersToQuery({ ...filters, page: res.last + 1 })}`, { replace: true });
                }}
              >
                {res.status === "more" ? "Loading" : L.loadMore}
              </Link>
            </div>
          )}
        </section>
      </div>

      <FilterSheet open={sheetOpen} onClose={() => setSheetOpen(false)} total={res.total} busy={loading} active={active} onClear={clear}>
        {facets ? <FilterForm type={type} filters={filters} facets={facets} onChange={update} idPrefix="m" /> : <FilterSkeleton />}
      </FilterSheet>
    </div>
  );
}

function SortSelect({ id, sorts, value, onChange, hideLabel = false }: { id: string; sorts: readonly Sort[]; value: Sort | undefined; onChange: (s: Sort | undefined) => void; hideLabel?: boolean }) {
  return (
    <div>
      <label htmlFor={id} className={hideLabel ? "visually-hidden" : "label mb-1 block"}>
        {L.sortBy}
      </label>
      <select id={id} className="input w-full" value={value ?? "newest"} onChange={(e) => onChange(e.target.value === "newest" ? undefined : (e.target.value as Sort))}>
        {sorts.map((s) => (
          <option key={s} value={s}>
            {SORTS[s]}
          </option>
        ))}
      </select>
    </div>
  );
}

function FilterSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-6">
      {[0, 1, 2].map((i) => (
        <div key={i}>
          <div className="h-4 w-20 bg-paper-2" />
          <div className="mt-2 h-12 bg-paper-2" />
        </div>
      ))}
    </div>
  );
}

/** Mobile filters: a bottom sheet. Changes apply live; the button shows the new count. */
function FilterSheet({
  open, onClose, total, busy, active, onClear, children,
}: {
  open: boolean;
  onClose: () => void;
  total: number;
  busy: boolean;
  active: number;
  onClear: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet lg:hidden"
      aria-labelledby="sheet-h"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-center justify-between border-b border-rule px-(--gutter) py-2">
          <h2 id="sheet-h" className="text-title">
            {L.filters}
          </h2>
          <button type="button" className="-mr-3 grid size-11 place-items-center" onClick={onClose} aria-label="Close filters">
            <X className="size-6" strokeWidth={1.75} aria-hidden />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-(--gutter) py-6">{children}</div>
        <div className="grid grid-cols-[auto_1fr] gap-3 border-t border-rule px-(--gutter) pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button type="button" className="btn btn-line" onClick={onClear} disabled={active === 0}>
            {L.clearFilters}
          </button>
          <button type="button" className="btn btn-ink" onClick={onClose}>
            {busy ? L.filters : plural(L.showResults, total)}
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function VehiclesPage() {
  return <ListingsPage type="vehicle_sale" />;
}
export function RentalsPage() {
  return <ListingsPage type="rental" />;
}
export function ServicesPage() {
  return <ListingsPage type="service" />;
}
export function PartsPage() {
  return <ListingsPage type="parts_offer" />;
}
