// Display formatters shared by the public site and dashboard.

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** "P 125,000" */
export function formatPrice(pula: number | null | undefined): string {
  if (pula == null) return "";
  return `P ${nf.format(pula)}`;
}

/** "P 450 / day" */
export function formatPricePerDay(pula: number | null | undefined): string {
  if (pula == null) return "";
  return `${formatPrice(pula)} / day`;
}

export function formatMileage(km: number | null | undefined): string {
  if (km == null) return "";
  return `${nf.format(km)} km`;
}

export function formatEngine(cc: number | null | undefined): string {
  if (cc == null) return "";
  return `${(cc / 1000).toFixed(1)} L`;
}

// Dates are shown in Botswana time.
const TZ = "Africa/Gaborone";
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });
const dayKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }); // YYYY-MM-DD

/** The Botswana calendar day, "2026-12-15". */
export function botswanaDay(ms: number): string {
  return dayKeyFmt.format(ms);
}

/** "3 Dec 2026" */
export function formatDate(ms: number): string {
  return dateFmt.format(ms);
}

function dayNumber(ms: number): number {
  return Math.floor(Date.parse(dayKeyFmt.format(ms)) / 86_400_000);
}

/** "Today", "Yesterday", "3 days ago" for the first 7 days, then "3 Dec 2026". */
export function relativeDay(ms: number, now = Date.now()): string {
  const diff = dayNumber(now) - dayNumber(ms);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return `${diff} days ago`;
  return formatDate(ms);
}

/**
 * Listing date line. renewed_at wins if set.
 *   { label: "Updated", date: "10 Dec 2026", relative: "2 days ago" }
 */
export function listedLine(publishedAt: number, renewedAt: number | null, now = Date.now()) {
  const updated = renewedAt != null && renewedAt > publishedAt;
  const ms = updated ? renewedAt! : publishedAt;
  return { label: updated ? "Updated" : "Listed", ms, date: formatDate(ms), relative: relativeDay(ms, now) };
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, "and")
    .replace(/\+/g, " plus")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function stockNumber(n: number): string {
  return `CF-${String(n).padStart(5, "0")}`;
}

const dateTimeFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Africa/Gaborone",
});

/** "11 Dec 2026, 14:05" in Botswana time. Dashboard only: the public site never shows times. */
export function formatDateTime(ms: number): string {
  return dateTimeFmt.format(ms);
}
