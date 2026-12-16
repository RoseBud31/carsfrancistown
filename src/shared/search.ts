// Public search filters, shared by the list pages (which keep them in the URL)
// and the Worker.
// No Zod here: this file is in the public bundle. The Worker validates with
// Zod in search-schema.ts, built from the same limits.
import { DRIVES, FUELS, TRANSMISSIONS, PAGE_SIZE, type Drive, type Fuel, type ListingType, type Transmission } from "./constants";

export const SORTS = {
  newest: "Newest",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
  year_desc: "Year: newest first",
  km_asc: "Mileage: lowest first",
} as const;
export type Sort = keyof typeof SORTS;

export const SORTS_BY_TYPE: Record<ListingType, readonly Sort[]> = {
  vehicle_sale: ["newest", "price_asc", "price_desc", "year_desc", "km_asc"],
  rental: ["newest", "price_asc", "price_desc"],
  service: ["newest"],
  parts_offer: ["newest", "price_asc", "price_desc"],
};

/** The few features offered as quick filters on vehicles (brief 6.1). 4x4 and Automatic are the drive and gearbox filters. */
export const KEY_FEATURES = ["air-conditioning", "diff-lock"] as const;

/** Limits for each filter. The Worker's Zod schema (search-schema.ts) is built from these. */
export const LIMITS = {
  price: [0, 100_000_000],
  year: [1950, 2200],
  km: [0, 5_000_000],
  page: [1, 200],
} as const;

export const SLUG_RE = /^[a-z0-9-]{1,60}$/;
export const FEATURES_RE = /^[a-z0-9-]{1,40}(,[a-z0-9-]{1,40}){0,7}$/;

export interface Filters {
  q?: string;
  brand?: string;
  model?: string;
  body?: string;
  dealer?: string;
  cat?: string;
  area?: string;
  pmin?: number;
  pmax?: number;
  ymin?: number;
  ymax?: number;
  kmmin?: number;
  kmmax?: number;
  gear?: Transmission;
  fuel?: Fuel;
  drive?: Drive;
  f?: string;
  h24?: "1";
  sort?: Sort;
  page?: number;
}
export type FilterKey = keyof Filters;

const text = (v: string) => {
  const t = v.trim();
  return t.length >= 1 && t.length <= 80 ? t : undefined;
};
const slug = (v: string) => (SLUG_RE.test(v) ? v : undefined);
const int = ([min, max]: readonly [number, number]) => (v: string) => {
  if (!/^\d{1,10}$/.test(v)) return undefined;
  const n = Number(v);
  return n >= min && n <= max ? n : undefined;
};
const oneOf = <T extends string>(values: readonly T[]) => (v: string) => ((values as readonly string[]).includes(v) ? (v as T) : undefined);

/** Reads one filter from its URL text; undefined when invalid. Mirrors the Worker's schema. */
export const FILTER_READERS: { [K in FilterKey]-?: (v: string) => Filters[K] } = {
  q: text,
  brand: slug,
  model: slug,
  body: slug,
  dealer: slug,
  cat: slug,
  area: text,
  pmin: int(LIMITS.price),
  pmax: int(LIMITS.price),
  ymin: int(LIMITS.year),
  ymax: int(LIMITS.year),
  kmmin: int(LIMITS.km),
  kmmax: int(LIMITS.km),
  gear: oneOf(TRANSMISSIONS.map((o) => o.value)),
  fuel: oneOf(FUELS.map((o) => o.value)),
  drive: oneOf(DRIVES.map((o) => o.value)),
  f: (v) => (FEATURES_RE.test(v) ? v : undefined),
  h24: (v) => (v === "1" ? "1" : undefined),
  sort: oneOf(Object.keys(SORTS) as Sort[]),
  page: int(LIMITS.page),
};

/** Which filters each list page offers. Others are ignored for that type. */
export const FILTERS_BY_TYPE: Record<ListingType, readonly FilterKey[]> = {
  vehicle_sale: ["q", "brand", "model", "body", "dealer", "pmin", "pmax", "ymin", "ymax", "kmmin", "kmmax", "gear", "fuel", "drive", "f", "sort", "page"],
  rental: ["q", "brand", "dealer", "pmin", "pmax", "gear", "sort", "page"],
  service: ["q", "cat", "h24", "area", "dealer", "sort", "page"],
  parts_offer: ["q", "cat", "dealer", "pmin", "pmax", "sort", "page"],
};

/**
 * Client side: reads filters from the URL, dropping anything invalid or not
 * offered for this type, so a hand-edited URL never breaks the page.
 */
export function readFilters(params: URLSearchParams, type: ListingType): Filters {
  const out: Record<string, unknown> = {};
  for (const key of FILTERS_BY_TYPE[type]) {
    const raw = params.get(key);
    if (raw == null || raw.trim() === "") continue;
    const v = FILTER_READERS[key](raw);
    if (v !== undefined) out[key] = v;
  }
  if (out.sort && !SORTS_BY_TYPE[type].includes(out.sort as Sort)) delete out.sort;
  if (out.model && !out.brand) delete out.model;
  return out as Filters;
}

/** Stable query string for filters (keys in a fixed order, page 1 and newest omitted). */
export function filtersToQuery(f: Filters): string {
  const p = new URLSearchParams();
  for (const key of Object.keys(FILTER_READERS) as FilterKey[]) {
    const v = f[key];
    if (v == null || v === "") continue;
    if (key === "page" && v === 1) continue;
    if (key === "sort" && v === "newest") continue;
    p.set(key, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function featureList(f: Filters): string[] {
  return f.f ? f.f.split(",") : [];
}

/** "CF-123", "cf00123" or "00123" → "CF-00123"; anything else → null. */
export function asStockNumber(q: string): string | null {
  const m = /^(?:cf)?[-\s]?(\d{1,6})$/i.exec(q.trim());
  return m ? `CF-${m[1].padStart(5, "0")}` : null;
}

export const SEARCH_PAGE_SIZE = PAGE_SIZE;

// Response shapes ------------------------------------------------------------

export interface FacetOption {
  value: string;
  label: string;
  count: number;
}

export interface Facets {
  brands: FacetOption[];
  /** Models keyed by brand slug. */
  models: Record<string, FacetOption[]>;
  bodies: FacetOption[];
  dealers: FacetOption[];
  categories: FacetOption[];
  areas: FacetOption[];
  gears: FacetOption[];
  fuels: FacetOption[];
  drives: FacetOption[];
  features: FacetOption[];
  price: { min: number; max: number } | null;
  year: { min: number; max: number } | null;
  km: { min: number; max: number } | null;
  h24: number;
}
