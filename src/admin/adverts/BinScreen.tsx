// Expired bin (brief 5, 8.4): expired adverts with a countdown to permanent
// deletion, filter by dealer, restore & renew or delete for good, one at a
// time or several at once.
import { useEffect, useId, useState } from "react";
import { Link } from "react-router";
import { LISTING_TYPE_LABELS } from "../../shared/constants";
import { imgSrc } from "../../shared/img";
import type { AdminListingRow } from "../../shared/schemas/listing";
import type { DealerOption } from "../../shared/schemas/dealer";
import { priceText } from "../../public-site/lib/listing";
import { StockTag } from "../../public-site/components/Wordmark";
import { api, ApiError } from "../api";
import { useMe } from "../AdminApp";
import { BinCountdown, Confirm, type LifecycleAction } from "./lifecycle-ui";

type Result = { items: AdminListingRow[]; total: number };

export function BinScreen() {
  const uid = useId();
  const { lifecycle } = useMe();
  const [dealer, setDealer] = useState("");
  const [dealers, setDealers] = useState<DealerOption[]>([]);
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState<{ action: LifecycleAction; ids: number[] } | null>(null);
  const [reload, setReload] = useState(0);
  const [done, setDone] = useState("");

  useEffect(() => {
    api<{ items: DealerOption[] }>("/dealers/options").then((r) => setDealers(r.items)).catch(() => undefined);
  }, []);
  useEffect(() => {
    const p = new URLSearchParams({ status: "expired", sort: "purge" });
    if (dealer) p.set("dealer", dealer);
    api<Result>(`/listings?${p}`)
      .then((r) => {
        setData(r);
        setSelected((s) => new Set([...s].filter((id) => r.items.some((i) => i.id === id))));
      })
      .catch((e: ApiError) => setError(e.message));
  }, [dealer, reload]);

  const items = data?.items ?? [];
  const allOn = items.length > 0 && items.every((i) => selected.has(i.id));
  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const rowsFor = (ids: number[]) => items.filter((i) => ids.includes(i.id));
  const finished = (action: LifecycleAction, count: number) => {
    setConfirm(null);
    setSelected(new Set());
    setDone(action === "renew" ? `Restored ${count}. ${count === 1 ? "It's" : "They're"} live again for ${lifecycle.advertDays} days.` : `Deleted ${count} for good.`);
    setReload((r) => r + 1);
  };

  return (
    <div>
      <h1 className="text-display-s leading-none">Expired bin</h1>
      <p className="mt-4 max-w-[60ch] text-muted">
        Adverts here are hidden from the site. Each is deleted for good, with its photos, {lifecycle.graceDays} days after it expired, unless you
        restore it first.
      </p>

      <div className="mt-8 flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="min-w-56">
          <label htmlFor={`${uid}-dealer`} className="label">
            Dealer
          </label>
          <select id={`${uid}-dealer`} className="input" value={dealer} onChange={(e) => setDealer(e.target.value)}>
            <option value="">All dealers</option>
            {dealers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-6 text-error">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="mt-6 bg-paper-2 px-4 py-3">
          {done}
        </p>
      )}

      {data && items.length === 0 && <p className="mt-10 text-muted">The bin is empty.</p>}
      {items.length > 0 && (
        <>
          <div className="sticky top-0 z-(--z-sticky) mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule bg-paper py-3">
            <label className="chip">
              <input type="checkbox" checked={allOn} onChange={() => setSelected(allOn ? new Set() : new Set(items.map((i) => i.id)))} />
              {allOn ? "Clear selection" : `Select all ${items.length}`}
            </label>
            {selected.size > 0 && (
              <>
                <span className="text-sm text-muted tabular-nums">{selected.size} selected</span>
                <button type="button" className="btn btn-sm btn-ink" onClick={() => setConfirm({ action: "renew", ids: [...selected] })}>
                  Restore & renew
                </button>
                <button type="button" className="link flex h-10 items-center text-sm text-error" onClick={() => setConfirm({ action: "purge", ids: [...selected] })}>
                  Delete for good
                </button>
              </>
            )}
          </div>
          {confirm && confirm.ids.length > 1 && (
            <div className="mt-3">
              <Confirm action={confirm.action} rows={rowsFor(confirm.ids)} onCancel={() => setConfirm(null)} onDone={() => finished(confirm.action, confirm.ids.length)} />
            </div>
          )}
          <ul>
            {items.map((it) => (
              <li key={it.id} className="grid grid-cols-[auto_4.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-b border-rule py-3 sm:grid-cols-[auto_6rem_minmax(0,1fr)_auto]">
                <label className="grid size-11 place-items-center">
                  <input type="checkbox" className="size-5 accent-ink" checked={selected.has(it.id)} onChange={() => toggle(it.id)} aria-label={`Select ${it.stock_number}`} />
                </label>
                <span className="block aspect-4/3 bg-paper-2">{it.thumb && <img src={imgSrc(it.thumb)} alt="" loading="lazy" className="size-full object-cover" />}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <StockTag stock={it.stock_number} />
                    <BinCountdown row={it} />
                  </div>
                  <Link to={`/admin/adverts/${it.id}`} className="link mt-1 block truncate font-medium">
                    {it.title}
                  </Link>
                  <p className="text-sm text-muted">
                    {LISTING_TYPE_LABELS[it.type]}, {it.dealer_name}, {priceText(it) || "no price"}
                  </p>
                </div>
                <div className="col-start-3 flex flex-wrap gap-x-1 sm:col-start-4">
                  <button type="button" className="link flex h-10 items-center px-2 text-sm font-medium" onClick={() => setConfirm({ action: "renew", ids: [it.id] })}>
                    Restore & renew
                  </button>
                  <button type="button" className="link flex h-10 items-center px-2 text-sm text-error" onClick={() => setConfirm({ action: "purge", ids: [it.id] })}>
                    Delete for good
                  </button>
                </div>
                {confirm && confirm.ids.length === 1 && confirm.ids[0] === it.id && (
                  <div className="col-span-full">
                    <Confirm action={confirm.action} rows={[it]} onCancel={() => setConfirm(null)} onDone={() => finished(confirm.action, 1)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {data && data.total > items.length && <p className="mt-4 text-sm text-muted">Showing the {items.length} deleted soonest of {data.total}.</p>}
        </>
      )}
    </div>
  );
}
