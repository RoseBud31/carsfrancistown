// The API URLs each public page loads. The app fetches them, and the Worker
// inlines their responses into the page's HTML under these same URLs, so they
// must be built in one place.
import type { ListingType } from "./constants";
import { filtersToQuery, type Filters } from "./search";

export const HOME_API = {
  vehicles: "/api/public/latest?type=vehicle_sale&limit=8",
  rentals: "/api/public/latest?type=rental&limit=4",
  services: "/api/public/latest?type=service&limit=4",
  dealers: "/api/public/dealers",
  counts: "/api/public/counts",
  featured: "/api/public/featured",
} as const;

export const listingApi = (stock: string) => `/api/public/listings/${encodeURIComponent(stock)}`;
export const dealerApi = (slug: string) => `/api/public/dealers/${encodeURIComponent(slug)}`;
export const dealersApi = (type: string | null) => `/api/public/dealers${type ? `?type=${type}` : ""}`;
export const contentPageApi = (slug: string) => `/api/public/pages/${encodeURIComponent(slug)}`;
export const facetsApi = (type: ListingType) => `/api/public/facets/${type}`;
export const searchApi = (type: ListingType, filters: Filters, page: number) =>
  `/api/public/search/${type}${filtersToQuery({ ...filters, page })}`;

/** A list page loads every page up to the one in its URL (at most 10), so Back finds the visitor's place. */
export function listPages(page: number): number[] {
  const from = Math.max(1, page - 9);
  return Array.from({ length: page - from + 1 }, (_, i) => from + i);
}
