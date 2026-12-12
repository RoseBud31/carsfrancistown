// Dealers (brief 8.3): list with search, type filter and live / expired
// counts; a dealer's page with their details, notes and adverts by status.
import { useEffect, useId, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { DAY_MS, DEALER_TYPES, DEALER_TYPE_LABELS, LISTING_TYPE_LABELS, type ListingType } from "../../shared/constants";
import { formatDate, formatDateTime } from "../../shared/format";
import { imgSrc } from "../../shared/img";
import { formatPhone } from "../../shared/phone";
import type { AdminDealer, AdminDealerListItem } from "../../shared/schemas/dealer";
import { priceText } from "../../public-site/lib/listing";
import { StockTag } from "../../public-site/components/Wordmark";
import { api, ApiError } from "../api";
import { DealerForm } from "./DealerForm";
import { useMe } from "../AdminApp";

export function DealersScreen() {
  const uid = useId();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [items, setItems] = useState<AdminDealerListItem[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (q.trim()) p.set("q", q.trim());
      if (type) p.set("type", type);
      if (status) p.set("status", status);
      api<{ items: AdminDealerListItem[] }>(`/dealers?${p}`)
        .then((r) => setItems(r.items))
        .catch((e: ApiError) => setError(e.message));
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, type, status]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-display-s leading-none">Dealers</h1>
        <Link to="/admin/dealers/new" className="btn btn-ink">
          <Plus className="size-[18px]" strokeWidth={1.75} aria-hidden />
          Add dealer
        </Link>
      </div>

      <div className="mt-8 grid gap-x-6 gap-y-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <label htmlFor={`${uid}-q`} className="label">
            Search
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-0 size-[18px] -translate-y-1/2 text-muted" strokeWidth={1.75} aria-hidden />
            <input id={`${uid}-q`} type="search" className="input pl-7" placeholder="Name, phone or area" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor={`${uid}-type`} className="label">
            Kind
          </label>
          <select id={`${uid}-type`} className="input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All kinds</option>
            {DEALER_TYPES.map((t) => (
              <option key={t} value={t}>
                {DEALER_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${uid}-status`} className="label">
            Status
          </label>
          <select id={`${uid}-status`} className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Active and inactive</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-6 text-error">
          {error}
        </p>
      )}
      {items && (
        <>
          <p className="mt-8 text-sm text-muted">{items.length === 0 ? "No dealers match." : `${items.length} dealer${items.length === 1 ? "" : "s"}`}</p>
          <ul className="mt-2 border-t border-rule">
            {items.map((d) => (
              <li key={d.id} className="border-b border-rule">
                <Link to={`/admin/dealers/${d.id}`} className="group grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="text-lg font-medium group-hover:underline">
                      {d.name}
                      {!d.is_active && <span className="ml-2 text-sm font-medium text-error">Inactive</span>}
                    </p>
                    <p className="text-sm text-muted">
                      {DEALER_TYPE_LABELS[d.type]}
                      {d.location && `, ${d.location}`}
                      {`, ${formatPhone(d.phone_1)}`}
                    </p>
                  </div>
                  <p className="text-sm tabular-nums">
                    <span className="font-medium">{d.active_count}</span> live
                    <span className="ml-4 font-medium">{d.expired_count}</span> expired
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

type DealerAdvert = {
  id: number;
  stock_number: string;
  type: ListingType;
  title: string;
  status: string;
  price: number | null;
  price_per_day: number | null;
  expires_at: number;
  thumb: string | null;
};

export function NewDealerScreen() {
  const navigate = useNavigate();
  return (
    <div className="max-w-[44rem]">
      <BackLink />
      <h1 className="mt-2 text-display-s leading-none">Add a dealer</h1>
      <div className="mt-8">
        <DealerForm onSaved={(d) => navigate(`/admin/dealers/${d.id}`, { replace: true })} />
      </div>
    </div>
  );
}

export function DealerScreen() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [dealer, setDealer] = useState<AdminDealer | null>(null);
  const [adverts, setAdverts] = useState<DealerAdvert[]>([]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<null | { count: number }>(null);
  const [confirmRenew, setConfirmRenew] = useState(false);
  const [renewDone, setRenewDone] = useState("");
  const { lifecycle } = useMe();

  useEffect(() => {
    api<{ item: AdminDealer; listings: DealerAdvert[] }>(`/dealers/${encodeURIComponent(id)}`)
      .then((r) => {
        setDealer(r.item);
        setAdverts(r.listings);
      })
      .catch((e: ApiError) => setError(e.message));
  }, [id]);

  if (error) return <p role="alert" className="text-error">{error}</p>;
  if (!dealer) return <p className="text-muted">Loading…</p>;

  const now = Date.now();
  const shown = (a: DealerAdvert) => (a.status === "active" && a.expires_at <= now ? "expired" : a.status);
  const groups = [
    { key: "active", title: "Live", items: adverts.filter((a) => shown(a) === "active") },
    { key: "expired", title: "Expired (in the bin)", items: adverts.filter((a) => shown(a) !== "active") },
  ];
  const renewable = adverts.filter((a) => a.status === "active" || a.status === "expired").length;

  const renewAll = async () => {
    setBusy(true);
    setActionError("");
    try {
      const r = await api<{ items: unknown[] }>(`/dealers/${dealer.id}/renew-all`, { method: "POST", body: {} });
      setConfirmRenew(false);
      setRenewDone(`Renewed ${r.items.length} advert${r.items.length === 1 ? "" : "s"}.`);
      const fresh = await api<{ item: AdminDealer; listings: DealerAdvert[] }>(`/dealers/${dealer.id}`);
      setAdverts(fresh.listings);
    } catch (e) {
      setActionError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const setActive = async (is_active: boolean) => {
    setBusy(true);
    setActionError("");
    try {
      const { item } = await api<{ item: AdminDealer }>(`/dealers/${dealer.id}`, { method: "PATCH", body: { is_active } });
      setDealer(item);
    } catch (e) {
      setActionError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (count: number) => {
    setBusy(true);
    setActionError("");
    try {
      await api(`/dealers/${dealer.id}${count ? `?with_adverts=${count}` : ""}`, { method: "DELETE" });
      navigate("/admin/dealers", { replace: true });
    } catch (e) {
      const ae = e as ApiError;
      setActionError(ae.message);
      setBusy(false);
    }
  };

  const phones = [
    { phone: dealer.phone_1, call: dealer.phone_1_call, wa: dealer.phone_1_whatsapp },
    ...(dealer.phone_2 ? [{ phone: dealer.phone_2, call: dealer.phone_2_call, wa: dealer.phone_2_whatsapp }] : []),
  ];

  return (
    <div>
      <BackLink />
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-display-s leading-none">{dealer.name}</h1>
          <p className="mt-3 text-muted">
            {DEALER_TYPE_LABELS[dealer.type]}
            {dealer.location && `, ${dealer.location}`}
            {!dealer.is_active && <span className="ml-2 font-medium text-error">Inactive: their adverts are hidden from the site</span>}
          </p>
        </div>
        <Link to={`/admin/adverts/new?dealer=${dealer.id}`} className="btn btn-ink">
          <Plus className="size-[18px]" strokeWidth={1.75} aria-hidden />
          Post an advert for them
        </Link>
      </div>

      <div className="mt-10 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          {editing ? (
            <section aria-label="Edit dealer">
              <DealerForm
                dealer={dealer}
                onCancel={() => setEditing(false)}
                onSaved={(d) => {
                  setDealer(d);
                  setEditing(false);
                }}
              />
            </section>
          ) : (
            <section aria-labelledby="dealer-details">
              <div className="flex items-baseline justify-between gap-4">
                <h2 id="dealer-details" className="text-2xl leading-none">
                  Details
                </h2>
                <button type="button" className="link flex h-10 items-center text-sm" onClick={() => setEditing(true)}>
                  Edit
                </button>
              </div>
              <dl className="mt-4 border-t border-rule">
                {phones.map((p, i) => (
                  <Row key={p.phone} label={i === 0 ? "Phone" : "Second phone"}>
                    <span className="tabular-nums">{formatPhone(p.phone)}</span>
                    <span className="ml-2 text-sm text-muted">{[p.call ? "Call" : "", p.wa ? "WhatsApp" : ""].filter(Boolean).join(" and ")}</span>
                  </Row>
                ))}
                {dealer.address && <Row label="Address">{dealer.address}</Row>}
                {dealer.about && <Row label="About">{dealer.about}</Row>}
                <Row label="Notes for staff">{dealer.internal_notes || <span className="text-muted">None</span>}</Row>
                <Row label="Added">{formatDateTime(dealer.created_at)}</Row>
              </dl>
            </section>
          )}

          {groups.map((g) =>
            g.items.length ? (
              <section key={g.key} aria-labelledby={`g-${g.key}`} className="mt-12">
                <h2 id={`g-${g.key}`} className="text-2xl leading-none">
                  {g.title} <span className="text-muted tabular-nums">{g.items.length}</span>
                </h2>
                <ul className="mt-4 border-t border-rule">
                  {g.items.map((a) => (
                    <li key={a.id} className="border-b border-rule">
                      <Link to={`/admin/adverts/${a.id}`} className="group grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-4 py-3">
                        <span className="block aspect-4/3 bg-paper-2">{a.thumb && <img src={imgSrc(a.thumb)} alt="" loading="lazy" className="size-full object-cover" />}</span>
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-x-3">
                            <StockTag stock={a.stock_number} />
                            <span className="text-sm text-muted">{LISTING_TYPE_LABELS[a.type]}</span>
                          </span>
                          <span className="mt-1 block truncate font-medium group-hover:underline">{a.title}</span>
                          <span className="block text-sm text-muted tabular-nums">{priceText(a) || "No price"}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null,
          )}
          {adverts.length === 0 && <p className="mt-12 text-muted">No adverts yet.</p>}
        </div>

        <aside aria-label="Dealer actions" className="flex flex-col gap-8 lg:border-l lg:border-rule lg:pl-8">
          <div>
            <h2 className="text-xl leading-none">Renew all</h2>
            <p className="mt-2 text-sm text-muted">For when the dealer pays for everything at once.</p>
            {confirmRenew ? (
              <div className="mt-3 bg-paper-2 p-4" role="alert">
                <p className="text-sm">
                  Renew all {renewable} for {lifecycle.advertDays} days. Live adverts get the days added to their end date; expired ones go live
                  again until {formatDate(Date.now() + lifecycle.advertDays * DAY_MS)}.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button type="button" className="btn btn-sm btn-ink" disabled={busy} onClick={renewAll} autoFocus>
                    Renew {renewable}
                  </button>
                  <button type="button" className="link flex h-10 items-center text-sm" onClick={() => setConfirmRenew(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn-sm btn-ink mt-3" disabled={!renewable || busy} onClick={() => (setRenewDone(""), setConfirmRenew(true))}>
                Renew all {renewable || ""}
              </button>
            )}
            {renewDone && (
              <p role="status" className="mt-2 text-sm">
                {renewDone}
              </p>
            )}
          </div>
          <div>
            <h2 className="text-xl leading-none">{dealer.is_active ? "Deactivate" : "Reactivate"}</h2>
            <p className="mt-2 text-sm text-muted">
              {dealer.is_active
                ? "Hides the dealer and all their adverts from the site. Nothing is deleted, and you can reactivate them any time."
                : "Shows the dealer and their live adverts on the site again."}
            </p>
            <button type="button" className="btn btn-sm mt-3 bg-paper-2 hover:bg-paper-3" disabled={busy} onClick={() => setActive(!dealer.is_active)}>
              {dealer.is_active ? "Deactivate dealer" : "Reactivate dealer"}
            </button>
          </div>
          <div>
            <h2 className="text-xl leading-none">Delete</h2>
            {confirmDelete ? (
              <div className="mt-2" role="alert">
                <p className="text-sm">
                  {confirmDelete.count
                    ? `This deletes ${dealer.name} and all ${confirmDelete.count} of their advert${confirmDelete.count === 1 ? "" : "s"}, with photos. It can't be undone.`
                    : `This deletes ${dealer.name} for good.`}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button type="button" className="btn btn-sm bg-error text-paper" disabled={busy} onClick={() => remove(confirmDelete.count)}>
                    {confirmDelete.count ? `Delete dealer and ${confirmDelete.count} advert${confirmDelete.count === 1 ? "" : "s"}` : "Delete dealer"}
                  </button>
                  <button type="button" className="link flex h-10 items-center text-sm" onClick={() => setConfirmDelete(null)}>
                    Keep
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-2 text-sm text-muted">
                  {adverts.length ? "They have adverts. Deactivating is usually better: deleting removes their adverts too." : "They have no adverts, so they can be deleted."}
                </p>
                <button type="button" className="link mt-2 flex h-10 items-center text-sm text-error" onClick={() => setConfirmDelete({ count: adverts.length })}>
                  Delete dealer
                </button>
              </>
            )}
          </div>
          {actionError && (
            <p role="alert" className="text-sm text-error">
              {actionError}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-rule py-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="whitespace-pre-line">{children}</dd>
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/admin/dealers" className="link inline-flex h-10 items-center gap-1.5 text-sm">
      <ArrowLeft className="size-4" strokeWidth={1.75} aria-hidden />
      Dealers
    </Link>
  );
}
