// Adverts: the form and API schema (brief 3.2, 8.2).
//
// A minimum valid vehicle advert is brand, model, price, one photo and a
// dealer. Everything else is optional. Fields that don't apply to the chosen
// type are dropped by applyType(), so a service never carries a gearbox.
import { z } from "zod";
import {
  CONDITIONS, DRIVES, DRIVING_SIDES, FUELS, LIFECYCLE_DEFAULTS, LISTING_STATUSES, LISTING_TYPES, SERVICE_HISTORIES, TRANSMISSIONS,
  type ListingStatus, type ListingType,
} from "../constants";
import { contactNumber, id, optEnum, optInt, optText } from "./common";

const values = <T extends readonly { value: string }[]>(o: T) => o.map((x) => x.value) as unknown as [T[number]["value"], ...T[number]["value"][]];

/** A photo in the advert, in display order: one already saved, or one just uploaded. */
export const photoRef = z.union([z.object({ id }), z.object({ upload: z.uuid() })]);
export type PhotoRef = z.infer<typeof photoRef>;

export const listingInputSchema = z
  .object({
    type: z.enum(LISTING_TYPES, { error: "Choose the kind of advert" }),
    dealer_id: id.nullable().optional(),
    /** Blank on vehicles means "build it from brand, model and year". */
    title: optText(120),

    brand_id: id.nullable().optional().transform((v) => v ?? null),
    model_id: id.nullable().optional().transform((v) => v ?? null),
    price: optInt(0, 100_000_000, "the price in pula"),
    price_per_day: optInt(0, 1_000_000, "the price per day in pula"),

    variant: optText(80),
    body_type_id: id.nullable().optional().transform((v) => v ?? null),
    // The upper limit (next year) is checked in superRefine: in a Worker, the
    // clock reads 1970 while modules load, so it can't be computed up here.
    year: optInt(1950, 2200, "the year"),
    mileage_km: optInt(0, 2_000_000, "the mileage in km"),
    transmission: optEnum(values(TRANSMISSIONS)),
    fuel: optEnum(values(FUELS)),

    engine_cc: optInt(50, 20_000, "the engine size in cc"),
    drive: optEnum(values(DRIVES)),
    driving_side: optEnum(values(DRIVING_SIDES)),
    colour: optText(40),
    condition: optEnum(values(CONDITIONS)),
    previous_owners: optInt(0, 50, "the number of owners"),
    service_history: optEnum(values(SERVICE_HISTORIES)),
    extra_notes: optText(2000),

    service_category_id: id.nullable().optional().transform((v) => v ?? null),
    available_24_7: z.boolean().default(false),
    area_served: optText(120),

    description: optText(4000),
    contact_override: z.array(contactNumber).min(1).max(2).nullable().optional().transform((v) => v ?? null),
    feature_ids: z.array(id).max(100).default([]),
    photos: z.array(photoRef).max(30).default([]),
  })
  .superRefine((v, ctx) => {
    const need = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (!v.dealer_id) need("dealer_id", "Choose the dealer");
    const maxYear = new Date().getUTCFullYear() + 1;
    if (v.year != null && v.year > maxYear) need("year", `Must be ${maxYear} or earlier`);
    const vehicle = v.type === "vehicle_sale" || v.type === "rental";
    if (vehicle) {
      if (!v.brand_id) need("brand_id", "Choose the brand");
      if (!v.model_id) need("model_id", "Choose the model");
      if (v.photos.length === 0) need("photos", "Add at least one photo");
    }
    if (v.type === "vehicle_sale" && v.price == null) need("price", "Enter the price");
    if (v.type === "rental" && v.price_per_day == null) need("price_per_day", "Enter the price per day");
    if (v.type === "service") {
      if (!v.title) need("title", "Enter a title, e.g. 24/7 breakdown mechanic");
      if (!v.service_category_id) need("service_category_id", "Choose the kind of service");
    }
    if (v.type === "parts_offer") {
      if (!v.title) need("title", "Enter a title, e.g. Hilux GD-6 spares");
      if (!v.service_category_id) need("service_category_id", "Choose the category");
    }
    const photoIds = v.photos.map((p) => ("id" in p ? `i${p.id}` : `u${p.upload}`));
    if (new Set(photoIds).size !== photoIds.length) need("photos", "A photo is listed twice");
  });

export type ListingInput = z.input<typeof listingInputSchema>;
export type ListingData = z.output<typeof listingInputSchema>;

const VEHICLE_FIELDS = [
  "brand_id", "model_id", "variant", "body_type_id", "year", "mileage_km", "transmission", "fuel", "engine_cc", "drive",
  "driving_side", "colour", "condition", "previous_owners", "service_history", "extra_notes",
] as const;

/** Clears the fields that don't belong to the advert's type. */
export function applyType(v: ListingData): ListingData {
  const out: ListingData = { ...v };
  const vehicle = v.type === "vehicle_sale" || v.type === "rental";
  if (!vehicle) {
    for (const k of VEHICLE_FIELDS) (out as Record<string, unknown>)[k] = null;
    out.feature_ids = [];
  }
  if (v.type !== "rental") out.price_per_day = null;
  if (v.type === "rental") out.price = null;
  if (v.type !== "service" && v.type !== "parts_offer") out.service_category_id = null;
  if (v.type !== "service") {
    out.available_24_7 = false;
    out.area_served = null;
  }
  return out;
}

/** Vehicle titles: "Toyota Hilux 2019". */
export function vehicleTitle(brand: string | null | undefined, model: string | null | undefined, year: number | null | undefined): string {
  return [brand, model, year].filter((x) => x != null && x !== "").join(" ");
}

export const MAX_PHOTOS = LIFECYCLE_DEFAULTS.maxPhotos;

// ---------------------------------------------------------------------------
// Shapes the dashboard API returns.

export interface AdminPhoto {
  id: number;
  key_full: string;
  key_thumb: string;
  width: number;
  height: number;
}

/** Everything the edit form needs. */
export interface AdminListing extends Omit<ListingData, "photos" | "dealer_id"> {
  id: number;
  stock_number: string;
  dealer_id: number;
  status: ListingStatus;
  published_at: number;
  renewed_at: number | null;
  expires_at: number;
  expired_at: number | null;
  purge_at: number | null;
  /** Paid slot in the home page slideshow, while in the future. */
  featured_at: number | null;
  featured_until: number | null;
  created_at: number;
  updated_at: number;
  created_by_name: string | null;
  updated_by_name: string | null;
  brand_name: string | null;
  model_name: string | null;
  dealer_name: string;
  photos: AdminPhoto[];
}

export interface AdminListingRow {
  id: number;
  stock_number: string;
  type: ListingType;
  title: string;
  status: ListingStatus;
  price: number | null;
  price_per_day: number | null;
  dealer_id: number;
  dealer_name: string;
  dealer_active: number;
  /** The dealer's WhatsApp number, for renewal reminders. */
  dealer_whatsapp: string | null;
  thumb: string | null;
  photo_count: number;
  last_listed_at: number;
  expires_at: number;
  purge_at: number | null;
  featured_until: number | null;
  created_by_name: string | null;
}

export const LISTING_SORTS = ["newest", "expiring", "purge", "price_high", "price_low", "stock"] as const;
export type ListingSort = (typeof LISTING_SORTS)[number];

export const listingQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  type: z.enum(LISTING_TYPES).optional(),
  /** "expiring": live adverts that end within the expiring-soon window. */
  status: z.enum([...LISTING_STATUSES, "expiring", "featured", "all"]).optional(),
  dealer: z.coerce.number().int().positive().optional(),
  created_by: z.coerce.number().int().positive().optional(),
  sort: z.enum(LISTING_SORTS).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
});

/** Feature an advert in the home page slideshow for N more days, or stop (0). */
export const featureSchema = z.object({ days: z.number().int().min(0).max(365) });

/** Managed lists the advert form needs, in one request. */
export interface Lookups {
  brands: { id: number; name: string; models: { id: number; name: string }[] }[];
  body_types: { id: number; name: string }[];
  service_categories: { id: number; name: string }[];
  part_categories: { id: number; name: string }[];
  feature_groups: { id: number; name: string; features: { id: number; name: string }[] }[];
  max_photos: number;
  can_add_brands: boolean;
}

export const nameSchema = z.object({
  name: z.string().trim().min(1, { error: "Enter a name" }).max(60, { error: "Keep it under 60 characters" }),
});

/** Bulk actions: renew, move to bin, delete permanently. */
export const idsSchema = z.object({ ids: z.array(id).min(1, { error: "Choose at least one advert" }).max(500) });
