// Dashboard home (brief 8.1): counts, adverts ending soon (renew in one tap or
// remind the dealer on WhatsApp), the bin's next deletions, and recent activity.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Plus } from "lucide-react";
import { LISTING_TYPES, LISTING_TYPE_LABELS, type ListingType } from "../../shared/constants";
import { formatDate, formatDateTime } from "../../shared/format";
import { daysLeft } from "../../shared/lifecycle";
import type { AdminListingRow } from "../../shared/schemas/listing";
import { StockTag } from "../../public-site/components/Wordmark";
import { api, ApiError } from "../api";
import { useMe } from "../AdminApp";
import { BinCountdown, Confirm, WhatsAppDealer } from "../adverts/lifecycle-ui";

interface Home {
  by_type: Partial<Record<ListingType, number>>;
  expiring: number;
  bin: number;
  dealers: number;
  visitors: { today: number; month: number };
  activity: { id: number; action: string; summary: string | null; created_at: number; who: string }[];
}

export function HomeScreen() {
  const me = useMe();
  const [home, setHome] = useState<Home | null>(null);
  const [expiring, setExpiring] = useState<AdminListingRow[]>([]);
  const [bin, setBin] = useState<AdminListingRow[]>([]);
  const [error, setError] = useState("");
  const [renewing, setRenewing] = useState<number | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    Promise.all([
      api<Home>("/home"),
      api<{ items: AdminListingRow[] }>("/listings?status=expiring&sort=expiring"),
      api<{ items: AdminListingRow[] }>("/listings?status=expired&sort=purge"),
    ])
      .then(([h, e, b]) => {
        setHome(h);
        setExpiring(e.items);
        setBin(b.items.slice(0, 5));
      })
      .catch((e: ApiError) => setError(e.message));
  }, [reload]);

  if (error) return <p role="alert" className="text-error">{error}</p>;
  if (!home) return <p className="text-muted">Loading…</p>;

  const live = LISTING_TYPES.reduce((n, t) => n + (home.by_type[t] ?? 0), 0);
  const now = Date.now();

  return (
    <div className="flex flex-col gap-14">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-display-s leading-none">Dashboard</h1>
          <Link to="/admin/adverts/new" className="btn btn-ink">
            <Plus className="size-[18px]" strokeWidth={1.75} aria-hidden />
            Post an advert
          </Link>
        </div>
        {me.role === "owner" && !me.name && (
          <p className="mt-6 max-w-[56ch] bg-paper-2 p-4">
            Add your name on the{" "}
            <Link to="/admin/users" className="link">
              Users
            </Link>{" "}
            screen so the audit log shows who made each change.
          </p>
        )}

        <ul className="mt-8 grid grid-cols-2 gap-px bg-rule lg:grid-cols-5">
          <Stat wide label="Live adverts" value={live} to="/admin/adverts?status=active" detail={LISTING_TYPES.filter((t) => home.by_type[t]).map((t) => `${home.by_type[t]} ${LISTING_TYPE_LABELS[t].toLowerCase()}`).join(", ") || "None yet"} />
          <Stat label={`Ending in ${me.lifecycle.expiringSoonDays} days`} value={home.expiring} to="/admin/adverts?status=expiring&sort=expiring" />
          <Stat label="In the bin" value={home.bin} to="/admin/bin" />
          <Stat label="Active dealers" value={home.dealers} to="/admin/dealers" />
          <Stat label="Visitors today" value={home.visitors.today} to="/admin/reports" detail={`${home.visitors.month.toLocaleString("en-US")} this month`} />
        </ul>
      </section>

      <section aria-labelledby="expiring-h">
        <h2 id="expiring-h" className="text-2xl leading-none">
          Ending soon
        </h2>
        {expiring.length === 0 ? (
          <p className="mt-4 text-muted">Nothing ends in the next {me.lifecycle.expiringSoonDays} days.</p>
        ) : (
          <ul className="mt-4 border-t border-rule">
            {expiring.map((it) => {
              const n = daysLeft(it.expires_at, now);
              return (
                <li key={it.id} className="border-b border-rule py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                      <div className="flex flex-wrap items-center gap-x-3">
                        <StockTag stock={it.stock_number} />
                        <span className={`text-sm font-medium ${n <= 1 ? "text-error" : ""}`}>
                          {n <= 1 ? "Ends today" : `Ends in ${n} days`}, {formatDate(it.expires_at)}
                        </span>
                      </div>
                      <Link to={`/admin/adverts/${it.id}`} className="link mt-1 block truncate font-medium">
                        {it.title}
                      </Link>
                      <p className="text-sm text-muted">{it.dealer_name}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1">
                      <button type="button" className="btn btn-sm btn-ink" onClick={() => setRenewing(it.id)} aria-expanded={renewing === it.id}>
                        Renew
                      </button>
                      <WhatsAppDealer phone={it.dealer_whatsapp} dealer={it.dealer_name} row={it} />
                    </div>
                  </div>
                  {renewing === it.id && (
                    <div className="mt-3">
                      <Confirm
                        action="renew"
                        rows={[it]}
                        onCancel={() => setRenewing(null)}
                        onDone={() => {
                          setRenewing(null);
                          setReload((r) => r + 1);
                        }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="bin-h">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="bin-h" className="text-2xl leading-none">
            Deleted next from the bin
          </h2>
          {home.bin > 0 && (
            <Link to="/admin/bin" className="link text-sm">
              Open the bin ({home.bin})
            </Link>
          )}
        </div>
        {bin.length === 0 ? (
          <p className="mt-4 text-muted">The bin is empty.</p>
        ) : (
          <ul className="mt-4 border-t border-rule">
            {bin.map((it) => (
              <li key={it.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 border-b border-rule py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                <StockTag stock={it.stock_number} />
                <BinCountdown row={it} className="justify-self-start sm:order-3" />
                <Link to={`/admin/adverts/${it.id}`} className="link col-span-2 min-w-0 truncate sm:order-2 sm:col-span-1">
                  {it.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="activity-h">
        <h2 id="activity-h" className="text-2xl leading-none">
          {me.role === "owner" ? "Recent activity" : "Your recent activity"}
        </h2>
        {home.activity.length === 0 ? (
          <p className="mt-4 text-muted">Nothing yet.</p>
        ) : (
          <ul className="mt-4 border-t border-rule">
            {home.activity.map((a) => (
              <li key={a.id} className="grid gap-x-6 gap-y-0.5 border-b border-rule py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
                <span className="text-sm text-muted tabular-nums">{formatDateTime(a.created_at)}</span>
                <span className="min-w-0">
                  {me.role === "owner" && <span className="font-medium">{a.who}: </span>}
                  {a.summary ?? a.action}
                </span>
              </li>
            ))}
          </ul>
        )}
        {me.role === "owner" && (
          <Link to="/admin/audit" className="link mt-3 inline-flex h-10 items-center text-sm">
            Full audit log
          </Link>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, to, detail, wide }: { label: string; value: number; to: string; detail?: string; wide?: boolean }) {
  return (
    <li className={`flex${wide ? " col-span-2 lg:col-span-1" : ""}`}>
      <Link to={to} className="flex w-full flex-col bg-paper p-4 transition-colors duration-(--dur-short) hover:bg-paper-2 sm:p-5">
        <span className="font-display text-3xl leading-none font-bold tabular-nums">{value.toLocaleString("en-US")}</span>
        <span className="mt-1 text-sm font-medium">{label}</span>
        {detail && <span className="mt-1 text-sm text-muted">{detail}</span>}
      </Link>
    </li>
  );
}
