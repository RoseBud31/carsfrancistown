// Renew, move to bin and delete permanently, with the confirmations the brief
// asks for: the new expiry date is shown before renewing, and permanent
// deletion says it can't be undone.
import { useState, type ReactNode } from "react";
import { MessageCircle } from "lucide-react";
import { DAY_MS } from "../../shared/constants";
import { formatDate } from "../../shared/format";
import { daysLeft, purgeTime, renewedExpiry, shownStatus } from "../../shared/lifecycle";
import { whatsappHref } from "../../shared/phone";
import { api, ApiError } from "../api";
import { useMe } from "../AdminApp";

export type LifecycleAction = "renew" | "bin" | "purge";

export interface LifecycleRow {
  id: number;
  stock_number: string;
  title: string;
  status: string;
  expires_at: number;
  purge_at: number | null;
}

export async function runAction(action: LifecycleAction, ids: number[]) {
  return api<{ items?: unknown[]; stocks?: string[] }>(`/listings/${action}`, { method: "POST", body: { ids } });
}

/** One line describing what an action will do, for the confirmation. */
export function useDescribe() {
  const { lifecycle } = useMe();
  return (action: LifecycleAction, rows: LifecycleRow[], now = Date.now()): string => {
    const one = rows.length === 1 ? rows[0] : null;
    if (action === "renew") {
      if (one) {
        const live = shownStatus(one.status, one.expires_at, now) === "active";
        const to = formatDate(renewedExpiry(one.status, one.expires_at, now, lifecycle.advertDays));
        return live ? `Renew ${one.stock_number} early: it stays live until ${to}.` : `Restore ${one.stock_number}: it goes live again until ${to}.`;
      }
      return `Renew ${rows.length} adverts for ${lifecycle.advertDays} days. Live ones get the days added to their current end date; expired ones go live until ${formatDate(now + lifecycle.advertDays * DAY_MS)}.`;
    }
    if (action === "bin") {
      const at = formatDate(now + lifecycle.graceDays * DAY_MS);
      return one
        ? `Hide ${one.stock_number} from the site now. It stays in the bin until ${at}, then is deleted for good.`
        : `Hide ${rows.length} adverts from the site now. They stay in the bin until ${at}.`;
    }
    return one
      ? `Delete ${one.stock_number} and its photos for good. This can't be undone.`
      : `Delete ${rows.length} adverts and their photos for good. This can't be undone.`;
  };
}

const VERB: Record<LifecycleAction, string> = { renew: "Renew", bin: "Move to bin", purge: "Delete for good" };

/** Inline confirmation strip: says what will happen, then does it. */
export function Confirm({
  action, rows, onDone, onCancel, label,
}: {
  action: LifecycleAction;
  rows: LifecycleRow[];
  onDone: () => void;
  onCancel: () => void;
  label?: string;
}) {
  const describe = useDescribe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true);
    setError("");
    try {
      await runAction(action, rows.map((r) => r.id));
      onDone();
    } catch (e) {
      setError((e as ApiError).message);
      setBusy(false);
    }
  };
  const restore = action === "renew" && rows.every((r) => shownStatus(r.status, r.expires_at, Date.now()) !== "active");
  return (
    <div role="alert" className={`flex flex-col gap-3 p-4 ${action === "purge" ? "bg-paper-3" : "bg-paper-2"}`}>
      <p>{describe(action, rows)}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={`btn btn-sm ${action === "purge" ? "bg-error text-paper" : "btn-ink"}`} disabled={busy} aria-busy={busy} onClick={go} autoFocus>
          {busy ? "Working…" : (label ?? (restore ? "Restore & renew" : VERB[action]))}
        </button>
        <button type="button" className="link flex h-10 items-center text-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && <p className="text-sm text-error">{error}</p>}
    </div>
  );
}

/** "Deleted for good in 6 days". */
export function BinCountdown({ row, className = "" }: { row: LifecycleRow; className?: string }) {
  const { lifecycle } = useMe();
  const n = daysLeft(purgeTime(row.purge_at, row.expires_at, lifecycle.graceDays), Date.now());
  return (
    <span className={`text-sm font-medium tabular-nums ${n <= 3 ? "text-error" : ""} ${className}`}>
      {n === 0 ? "Deleted tonight" : `Deleted for good in ${n} day${n === 1 ? "" : "s"}`}
    </span>
  );
}

/** Opens WhatsApp with a renewal reminder to the dealer. */
export function WhatsAppDealer({ phone, dealer, row, children }: { phone: string | null; dealer: string; row: LifecycleRow; children?: ReactNode }) {
  const { lifecycle } = useMe();
  if (!phone) return null;
  const message = `Hello ${dealer}, your advert "${row.title}" (${row.stock_number}) on Cars Francistown ends on ${formatDate(row.expires_at)}. Would you like to renew it for another ${lifecycle.advertDays} days?`;
  return (
    <a href={whatsappHref(phone, message)} target="_blank" rel="noopener" className="link flex h-10 items-center gap-1.5 px-2 text-sm">
      <MessageCircle className="size-4" strokeWidth={1.75} aria-hidden />
      {children ?? "WhatsApp dealer"}
    </a>
  );
}
