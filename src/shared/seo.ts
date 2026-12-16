// Page titles and descriptions, shared by the Worker (which writes them into
// the HTML) and the app (which sets the tab title on navigation), so a crawler
// sees the same title with or without running the scripts. The wording comes
// from the Owner's site text (meta.*) and SEO settings.
import { DEALER_TYPE_LABELS, FUELS, TRANSMISSIONS, optionLabel, type DealerType, type ListingType } from "./constants";
import { formatMileage, formatPrice, formatPricePerDay } from "./format";
import type { SiteText } from "./site-defaults";
import type { ListingCardData } from "./types";

/** Replaces {name} placeholders; unknown ones are left as they are. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

/** "Hilux 2019 for sale in Francistown" → "Hilux 2019 for sale in Francistown | Cars Francistown". */
export function fullTitle(seo: { siteName: string; titleTemplate: string }, page: string): string {
  return page ? seo.titleTemplate.replace("{page}", page) : seo.siteName;
}

export function homeTitle(t: SiteText): string {
  return t.meta.homeTitle;
}

/** A category page (/parts?cat=engines) is titled by its category, e.g. "Engines in Francistown, Botswana". */
export function listTitle(t: SiteText, type: ListingType, category?: string): string {
  return fill(t.meta.listTitle, { heading: category || t.lists[type].heading });
}

export function listDescription(t: SiteText, type: ListingType, category?: string): string {
  return fill(t.meta.listDescription, { heading: category || t.lists[type].heading });
}

export function advertTitle(t: SiteText, it: Pick<ListingCardData, "type" | "title">): string {
  const template = it.type === "vehicle_sale" ? t.meta.vehicleTitle : it.type === "rental" ? t.meta.rentalTitle : t.meta.otherTitle;
  return fill(template, { title: it.title });
}

/** "Toyota Hilux 2019, P 385,000, 82,000 km, Manual from Tati Auto Sales in Francistown…" */
export function advertDescription(t: SiteText, it: ListingCardData): string {
  const price =
    it.type === "rental" ? (it.price_per_day != null ? formatPricePerDay(it.price_per_day) : "") : it.price != null ? formatPrice(it.price) : "";
  const parts = [
    it.title,
    price,
    it.mileage_km != null ? formatMileage(it.mileage_km) : "",
    it.transmission ? optionLabel(TRANSMISSIONS, it.transmission) : "",
    it.fuel ? optionLabel(FUELS, it.fuel) : "",
    it.service_category ?? "",
  ].filter(Boolean);
  return fill(t.meta.advertDescription, { summary: parts.join(", "), dealer: it.dealer_name, stock: it.stock_number });
}

export function dealersTitle(t: SiteText): string {
  return t.meta.dealersTitle;
}

export function dealerTitle(t: SiteText, name: string): string {
  return fill(t.meta.dealerTitle, { name });
}

export function dealerDescription(t: SiteText, name: string, type: DealerType): string {
  return fill(t.meta.dealerDescription, { name, type: DEALER_TYPE_LABELS[type].toLowerCase() });
}
