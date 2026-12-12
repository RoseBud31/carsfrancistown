import { LISTING_TYPE_PATH, TRANSMISSIONS, FUELS, optionLabel, type ListingType } from "../../shared/constants";
import { formatMileage, formatPrice, formatPricePerDay, listedLine } from "../../shared/format";
import { site } from "../site";
import type { ListingCardData } from "../../shared/types";

export function listingHref(type: ListingType, stock: string) {
  return `/${LISTING_TYPE_PATH[type]}/${stock}`;
}

/** "Listed 3 days ago", "Updated today", "Listed 3 Dec 2026" */
export function listedText(publishedAt: number, renewedAt: number | null) {
  const l = listedLine(publishedAt, renewedAt);
  const rel = /^\d/.test(l.relative) ? l.relative : l.relative.charAt(0).toLowerCase() + l.relative.slice(1);
  return { short: `${l.label} ${rel}`, full: `${l.label} ${l.date}`, relative: rel, label: l.label, date: l.date };
}

export function priceText(it: Pick<ListingCardData, "type" | "price" | "price_per_day">) {
  if (it.type === "rental") return it.price_per_day != null ? formatPricePerDay(it.price_per_day) : site.labels.priceOnRequest;
  if (it.price != null) return formatPrice(it.price);
  return it.type === "service" ? "" : site.labels.priceOnRequest;
}

/** Up to three short specs for a vehicle card. Skips the year if the title already shows it. */
export function cardSpecs(it: ListingCardData) {
  const specs: { key: "year" | "km" | "gear" | "fuel"; text: string }[] = [];
  if (it.year && !it.title.includes(String(it.year))) specs.push({ key: "year", text: String(it.year) });
  if (it.mileage_km != null) specs.push({ key: "km", text: formatMileage(it.mileage_km) });
  if (it.transmission) specs.push({ key: "gear", text: optionLabel(TRANSMISSIONS, it.transmission) });
  if (specs.length < 3 && it.fuel) specs.push({ key: "fuel", text: optionLabel(FUELS, it.fuel) });
  return specs.slice(0, 3);
}
