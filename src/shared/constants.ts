// Enums shared by the public site, the dashboard, the Worker and scripts.
// Stored values are lowercase keys; labels are display defaults.

export const LISTING_TYPES = ["vehicle_sale", "rental", "service", "parts_offer"] as const;
export type ListingType = (typeof LISTING_TYPES)[number];

export const LISTING_TYPE_LABELS: Record<ListingType, string> = {
  vehicle_sale: "Vehicle for sale",
  rental: "Rental",
  service: "Service",
  parts_offer: "Engines & parts",
};

/** Public URL section for each listing type, e.g. /vehicles/CF-00001 */
export const LISTING_TYPE_PATH: Record<ListingType, string> = {
  vehicle_sale: "vehicles",
  rental: "rentals",
  service: "services",
  parts_offer: "parts",
};

export const DEALER_TYPES = ["car_dealer", "rental_company", "service_provider", "parts_seller"] as const;
export type DealerType = (typeof DEALER_TYPES)[number];

export const DEALER_TYPE_LABELS: Record<DealerType, string> = {
  car_dealer: "Car dealer",
  rental_company: "Car rental",
  service_provider: "Service provider",
  parts_seller: "Parts seller",
};

export const LISTING_STATUSES = ["active", "expired", "deleted"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const ROLES = ["owner", "staff"] as const;
export type Role = (typeof ROLES)[number];

type Options<T extends string> = readonly { value: T; label: string }[];

export const TRANSMISSIONS = [
  { value: "manual", label: "Manual" },
  { value: "automatic", label: "Automatic" },
] as const satisfies Options<string>;
export type Transmission = (typeof TRANSMISSIONS)[number]["value"];

export const FUELS = [
  { value: "petrol", label: "Petrol" },
  { value: "diesel", label: "Diesel" },
  { value: "hybrid", label: "Hybrid" },
  { value: "electric", label: "Electric" },
  { value: "lpg", label: "LPG" },
] as const satisfies Options<string>;
export type Fuel = (typeof FUELS)[number]["value"];

export const DRIVES = [
  { value: "2wd", label: "2WD" },
  { value: "4x4", label: "4x4" },
  { value: "awd", label: "AWD" },
] as const satisfies Options<string>;
export type Drive = (typeof DRIVES)[number]["value"];

export const DRIVING_SIDES = [
  { value: "rhd", label: "Right-hand drive" },
  { value: "lhd", label: "Left-hand drive" },
] as const satisfies Options<string>;
export type DrivingSide = (typeof DRIVING_SIDES)[number]["value"];

export const CONDITIONS = [
  { value: "used", label: "Used" },
  { value: "new", label: "New" },
  { value: "damaged", label: "Accident-damaged / non-runner" },
] as const satisfies Options<string>;
export type Condition = (typeof CONDITIONS)[number]["value"];

export const SERVICE_HISTORIES = [
  { value: "full", label: "Full" },
  { value: "partial", label: "Partial" },
  { value: "none", label: "None" },
] as const satisfies Options<string>;
export type ServiceHistory = (typeof SERVICE_HISTORIES)[number]["value"];

export function optionLabel(options: Options<string>, value: string | null | undefined): string {
  if (!value) return "";
  return options.find((o) => o.value === value)?.label ?? value;
}

/** Lifecycle defaults. The Owner can change these in settings (Phase 6). */
export const LIFECYCLE_DEFAULTS = {
  advertDays: 35,
  graceDays: 14,
  expiringSoonDays: 5,
  maxPhotos: 10,
} as const;

export const DAY_MS = 24 * 60 * 60 * 1000;
export const PAGE_SIZE = 24;
