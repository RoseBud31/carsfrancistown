// API response shapes shared by the Worker and the public site.
import type { ListingType, DealerType } from "./constants";

export interface ContactNumber {
  phone: string; // E.164
  call: boolean;
  whatsapp: boolean;
}

/** One advert in a list (cards). Thumbnails only. */
export interface ListingCardData {
  stock_number: string;
  type: ListingType;
  title: string;
  variant: string | null;
  price: number | null;
  price_per_day: number | null;
  year: number | null;
  mileage_km: number | null;
  transmission: string | null;
  fuel: string | null;
  available_24_7: number;
  service_category: string | null;
  area_served: string | null;
  published_at: number;
  renewed_at: number | null;
  dealer_name: string;
  dealer_slug: string;
  /** E.164 number to WhatsApp from the card, or null. */
  whatsapp: string | null;
  thumb: string | null;
  thumb_w: number | null;
  thumb_h: number | null;
}

export interface ListingPhoto {
  full: string;
  thumb: string;
  /** 960px copy for phones; null for photos uploaded before it existed. */
  medium: string | null;
  width: number;
  height: number;
}

export interface FeatureGroup {
  group: string;
  features: string[];
}

export interface ListingDetail extends ListingCardData {
  brand: string | null;
  model: string | null;
  body_type: string | null;
  engine_cc: number | null;
  drive: string | null;
  driving_side: string | null;
  colour: string | null;
  condition: string | null;
  previous_owners: number | null;
  service_history: string | null;
  extra_notes: string | null;
  description: string | null;
  photos: ListingPhoto[];
  features: FeatureGroup[];
  contacts: ContactNumber[];
  dealer: {
    name: string;
    slug: string;
    type: DealerType;
    location: string | null;
  };
}

export interface ListingGone {
  status: "expired";
  stock_number: string;
  title: string;
  type: ListingType;
  dealer: { name: string; slug: string };
  /** A few live adverts like it: same kind, same brand or dealer first. */
  similar: ListingCardData[];
}

export interface DealerSummary {
  slug: string;
  name: string;
  type: DealerType;
  location: string | null;
  logo_key: string | null;
  active_count: number;
}

export type SectionCounts = Record<ListingType, number>;

export interface SearchResult {
  items: ListingCardData[];
  total: number;
  page: number;
  page_size: number;
}

/** A slide in the home page hero: a paid featured advert, or the latest cars when none are featured. */
export interface HeroSlide extends ListingCardData {
  photo: ListingPhoto | null;
}

export interface HeroSlides {
  featured: boolean;
  items: HeroSlide[];
}

export interface DealerPageData {
  dealer: DealerSummary & {
    address: string | null;
    about: string | null;
    contacts: ContactNumber[];
  };
  items: ListingCardData[];
}

export interface DealerGone {
  status: "inactive";
  name: string;
}

/** Saved and recently viewed adverts, looked up by stock number. */
export interface CardsByStock {
  items: ListingCardData[];
  /** Stock numbers that have ended or no longer exist. */
  gone: string[];
}

export interface ContentPage {
  slug: string;
  title: string;
  body: string;
  updated_at: number;
  /** Optional search title and description set by the Owner. */
  meta_title: string | null;
  meta_description: string | null;
}

