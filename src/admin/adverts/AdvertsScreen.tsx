// Adverts list (brief 8.2): search by stock number, brand, model or dealer;
// filter by type, status, dealer and who posted it; sort. Renew and Move to
// bin arrive with the lifecycle in Phase 4.
import { useEffect, useId, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Check, Copy, ExternalLink, Link2, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { LISTING_TYPES, LISTING_TYPE_LABELS } from "../../shared/constants";
import { formatDateTime } from "../../shared/format";
import { imgSrc } from "../../shared/img";
import type { AdminListingRow, ListingSort } from "../../shared/schemas/listing";
import type { DealerOption } from "../../shared/schemas/dealer";
import { listingHref, priceText } from "../../public-site/lib/listing";
import { StockTag } from "../../public-site/components/Wordmark";
import { api, ApiError } from "../api";
import { useCopy } from "../ui";
import { BinCountdown, Confirm, type LifecycleAction } from "./lifecycle-ui";

const SORTS: { value: ListingSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "expiring", label: "Expiring soonest" },
  { value: "price_high", label: "Price, high to low" },
  { value: "price_low", label: "Price, low to high" },
  { value: "stock", label: "Stock number" },
];
const STATUSES = [
  { value: "", label: "Live and expired" },
  { value: "active", label: "Live" },
  { value: "expiring", label: "Ending soon" },
  { value: "featured", label: "In the home page slideshow" },
  { value: "expired", label: "Expired (in the bin)" },
];

type Result = { items: AdminListingRow[]; total: number; page: number; page_size: number };

export function AdvertsScreen() {
  const uid = useId();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [dealers, setDealers] = useState<DealerOption[]>([]);
  const [creators, setCreators] = useState<{ id: number; name: string }[]>([]);
  const { copied, copy } = useCopy();
  const [confirm, setConfirm] = useState<{ id: number; action: LifecycleAction } | null>(null);
  const [reload, setReload] = useState(0);

  const query = params.toString();
  useEffect(() => {
    setError("");
    api<Result>(`/listings${query ? `?${query}` : ""}`)
      .then(setData)
      .catch((e: ApiError) => setError(e.message));
  }, [query, reload]);

  useEffect(() => {
    api<{ items: DealerOption[] }>("/dealers/options").then((r) => setDealers(r.items)).catch(() => undefined);
    api<{ items: { id: number; name: string }[] }>("/listings/creators").then((r) => setCreators(r.items)).catch(() => undefined);
  }, []);

  // Search as you type, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("q") ?? "") !== q.trim()) setFilter("q", q.trim());
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  function setFilter(key: string, value: string) {
    setParams((p) => {
      const next = new URLSearchParams(p);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== "page") next.delete("page");
      return next;
    }, { replace: true });
  }

  const page = data?.page ?? 1;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const f = (k: string) => `${uid}-${k}`;
  const select = (key: string, label: string, options: { value: string; label: string }[]) => (
    <div>
      <label htmlFor={f(key)} className="label">
        {label}
      </label>
      <select id={f(key)} className="input" value={params.get(key) ?? ""} onChange={(e) => setFilter(key, e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-display-s leading-none">Adverts</h1>
        <Link to="/admin/adverts/new" className="btn btn-ink">
          <Plus className="size-[18px]" strokeWidth={1.75} aria-hidden />
          Post an advert
        </Link>
      </div>

      <div className="mt-8 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-3">
          <label htmlFor={f("q")} className="label">
            Search
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-0 size-[18px] -translate-y-1/2 text-muted" strokeWidth={1.75} aria-hidden />
            <input
              id={f("q")}
              type="search"
              className="input pl-7"
              placeholder="Stock number, brand, model or dealer"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
        {select("type", "Kind", [{ value: "", label: "All kinds" }, ...LISTING_TYPES.map((t) => ({ value: t, label: LISTING_TYPE_LABELS[t] }))])}
        {select("status", "Status", STATUSES)}
        {select("sort", "Sort", SORTS.map((s) => ({ value: s.value === "newest" ? "" : s.value, label: s.label })))}
        {select("dealer", "Dealer", [{ value: "", label: "All dealers" }, ...dealers.map((d) => ({ value: String(d.id), label: d.name }))])}
        {select("created_by", "Posted by", [{ value: "", label: "Anyone" }, ...creators.map((c) => ({ value: String(c.id), label: c.name }))])}
      </div>

      {error && (
        <p role="alert" className="mt-6 text-error">
          {error}
        </p>
      )}
      {data && (
        <>
          <p className="mt-8 text-sm text-muted" aria-live="polite">
            {data.total === 0 ? "No adverts match." : `${data.total.toLocaleString("en-US")} advert${data.total === 1 ? "" : "s"}`}
          </p>
          <ul className="mt-2 border-t border-rule">
            {data.items.map((it) => {
              const href = listingHref(it.type, it.stock_number);
              const active = it.status === "active";
              const live = active && it.dealer_active === 1;
              const act = (action: LifecycleAction, label: string, Icon: typeof Pencil) => (
                <button type="button" className="link flex h-10 items-center gap-1.5 px-2 text-sm" aria-expanded={confirm?.id === it.id && confirm.action === action} onClick={() => setConfirm({ id: it.id, action })}>
                  <Icon className="size-4" strokeWidth={1.75} aria-hidden />
                  {label}
                </button>
              );
              return (
                <li key={it.id} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 gap-y-2 border-b border-rule py-4 sm:grid-cols-[7rem_minmax(0,1fr)_auto]">
                  <Link to={`/admin/adverts/${it.id}`} className="row-span-2 block aspect-4/3 bg-paper-2 sm:row-span-1" tabIndex={-1} aria-hidden>
                    {it.thumb && <img src={imgSrc(it.thumb)} alt="" loading="lazy" className="size-full object-cover" />}
                  </Link>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <StockTag stock={it.stock_number} />
                      <span className="text-sm text-muted">{LISTING_TYPE_LABELS[it.type]}</span>
                      <RowStatus row={it} />
                    </div>
                    <Link to={`/admin/adverts/${it.id}`} className="link mt-1.5 block truncate text-lg font-medium">
                      {it.title}
                    </Link>
                    <p className="mt-0.5 font-medium tabular-nums">
                      {priceText({ type: it.type, price: it.price, price_per_day: it.price_per_day }) || "No price"}
                    </p>
                    <p className="mt-0.5 text-sm text-muted">
                      {it.dealer_name}
                      {!it.dealer_active && " (dealer inactive)"}, {it.photo_count} photo{it.photo_count === 1 ? "" : "s"}
                      {it.created_by_name && `, posted by ${it.created_by_name}`}
                    </p>
                  </div>
                  <div className="col-start-2 flex flex-wrap items-center gap-x-1 sm:col-start-3 sm:justify-end sm:self-center">
                    <RowAction to={`/admin/adverts/${it.id}`} icon={Pencil} label="Edit" />
                    <RowAction to={`/admin/adverts/new?from=${it.id}`} icon={Copy} label="Duplicate" />
                    {live && <RowAction href={href} icon={ExternalLink} label="View" />}
                    {live && (
                      <button type="button" className="link flex h-10 items-center gap-1.5 px-2 text-sm" onClick={() => copy(it.stock_number, `${location.origin}${href}`)}>
                        {copied === it.stock_number ? <Check className="size-4" strokeWidth={1.75} aria-hidden /> : <Link2 className="size-4" strokeWidth={1.75} aria-hidden />}
                        {copied === it.stock_number ? "Copied" : "Copy link"}
                      </button>
                    )}
                    {act("renew", active ? "Renew" : "Restore", RotateCcw)}
                    {active ? act("bin", "Move to bin", Trash2) : act("purge", "Delete for good", Trash2)}
                  </div>
                  {confirm?.id === it.id && (
                    <div className="col-span-full">
                      <Confirm
                        action={confirm.action}
                        rows={[it]}
                        onCancel={() => setConfirm(null)}
                        onDone={() => {
                          setConfirm(null);
                          setReload((r) => r + 1);
                        }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-6 flex items-center gap-4">
              <button type="button" className="btn btn-sm bg-paper-2 hover:bg-paper-3" disabled={page <= 1} onClick={() => setFilter("page", String(page - 1))}>
                Previous
              </button>
              <span className="text-sm text-muted tabular-nums">
                Page {page} of {pages}
              </span>
              <button type="button" className="btn btn-sm bg-paper-2 hover:bg-paper-3" disabled={page >= pages} onClick={() => setFilter("page", String(page + 1))}>
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function RowStatus({ row }: { row: AdminListingRow }) {
  if (row.status !== "active") return <BinCountdown row={row} className="text-error" />;
  const featured = row.featured_until != null && row.featured_until > Date.now();
  return (
    <span className="text-sm text-muted">
      Live until {formatDateTime(row.expires_at).split(",")[0]}
      {featured && <span className="block text-ink">In the slideshow until {formatDateTime(row.featured_until!).split(",")[0]}</span>}
    </span>
  );
}

function RowAction({ to, href, icon: Icon, label }: { to?: string; href?: string; icon: typeof Pencil; label: string }) {
  const inner = (
    <>
      <Icon className="size-4" strokeWidth={1.75} aria-hidden />
      {label}
    </>
  );
  const cls = "link flex h-10 items-center gap-1.5 px-2 text-sm";
  return to ? (
    <Link to={to} className={cls}>
      {inner}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener" className={cls}>
      {inner}
    </a>
  );
}
