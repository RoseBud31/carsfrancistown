// The advert form's values, and conversions to the API body and to the
// public page's data for the preview.
import {
  LISTING_TYPE_LABELS,
  type Condition, type DealerType, type Drive, type DrivingSide, type Fuel, type ListingType, type ServiceHistory, type Transmission,
} from "../../shared/constants";
import { formatPhone, normalizePhone } from "../../shared/phone";
import type { DealerOption } from "../../shared/schemas/dealer";
import { vehicleTitle, type AdminListing, type ListingInput, type Lookups } from "../../shared/schemas/listing";
import type { ContactNumber, ListingDetail } from "../../shared/types";
import { photoRefs, type Photo } from "../photos/usePhotos";

export interface Values {
  type: ListingType;
  dealer_id: number | null;
  title: string;
  brand_id: number | null;
  model_id: number | null;
  price: string;
  price_per_day: string;
  variant: string;
  body_type_id: number | null;
  year: string;
  mileage_km: string;
  transmission: Transmission | null;
  fuel: Fuel | null;
  engine_cc: string;
  drive: Drive | null;
  driving_side: DrivingSide | null;
  colour: string;
  condition: Condition | null;
  previous_owners: string;
  service_history: ServiceHistory | null;
  extra_notes: string;
  service_category_id: number | null;
  available_24_7: boolean;
  area_served: string;
  description: string;
  use_contact: boolean;
  contacts: { phone: string; call: boolean; whatsapp: boolean }[];
  feature_ids: number[];
}

export const isVehicle = (t: ListingType) => t === "vehicle_sale" || t === "rental";

/** Which kind of dealer usually posts each kind of advert. */
export const DEALER_FOR: Record<ListingType, DealerType> = {
  vehicle_sale: "car_dealer",
  rental: "rental_company",
  service: "service_provider",
  parts_offer: "parts_seller",
};

const digits = (s: string) => s.replace(/\D/g, "");
const num = (s: string) => (digits(s) ? Number(digits(s)) : null);
const str = (n: number | null | undefined) => (n == null ? "" : String(n));
export const groupDigits = (s: string) => (digits(s) ? Number(digits(s).slice(0, 12)).toLocaleString("en-US") : "");

export function blankValues(type: ListingType = "vehicle_sale"): Values {
  return {
    type,
    dealer_id: null,
    title: "",
    brand_id: null,
    model_id: null,
    price: "",
    price_per_day: "",
    variant: "",
    body_type_id: null,
    year: "",
    mileage_km: "",
    transmission: null,
    fuel: null,
    engine_cc: "",
    drive: null,
    driving_side: "rhd", // Botswana drives on the left; most cars are RHD
    colour: "",
    condition: null,
    previous_owners: "",
    service_history: null,
    extra_notes: "",
    service_category_id: null,
    available_24_7: false,
    area_served: "",
    description: "",
    use_contact: false,
    contacts: [{ phone: "", call: true, whatsapp: true }],
    feature_ids: [],
  };
}

export function fromListing(l: AdminListing): Values {
  return {
    type: l.type,
    dealer_id: l.dealer_id,
    title: l.title ?? "",
    brand_id: l.brand_id,
    model_id: l.model_id,
    price: groupDigits(str(l.price)),
    price_per_day: groupDigits(str(l.price_per_day)),
    variant: l.variant ?? "",
    body_type_id: l.body_type_id,
    year: str(l.year),
    mileage_km: groupDigits(str(l.mileage_km)),
    transmission: l.transmission,
    fuel: l.fuel,
    engine_cc: str(l.engine_cc),
    drive: l.drive,
    driving_side: l.driving_side,
    colour: l.colour ?? "",
    condition: l.condition,
    previous_owners: str(l.previous_owners),
    service_history: l.service_history,
    extra_notes: l.extra_notes ?? "",
    service_category_id: l.service_category_id,
    available_24_7: l.available_24_7,
    area_served: l.area_served ?? "",
    description: l.description ?? "",
    use_contact: !!l.contact_override,
    contacts: l.contact_override?.map((c) => ({ ...c, phone: formatPhone(c.phone) })) ?? [{ phone: "", call: true, whatsapp: true }],
    feature_ids: l.feature_ids,
  };
}

/** True when the stored title is just the automatic one, so edits keep it automatic. */
export function isAutoTitle(l: AdminListing): boolean {
  return isVehicle(l.type) && l.title === vehicleTitle(l.brand_name, l.model_name, l.year);
}

export function toBody(v: Values, photos: Photo[]): ListingInput {
  const contacts = v.contacts.filter((c) => c.phone.trim());
  return {
    type: v.type,
    dealer_id: v.dealer_id,
    title: v.title,
    brand_id: v.brand_id,
    model_id: v.model_id,
    price: num(v.price),
    price_per_day: num(v.price_per_day),
    variant: v.variant,
    body_type_id: v.body_type_id,
    year: num(v.year),
    mileage_km: num(v.mileage_km),
    transmission: v.transmission,
    fuel: v.fuel,
    engine_cc: num(v.engine_cc),
    drive: v.drive,
    driving_side: v.driving_side,
    colour: v.colour,
    condition: v.condition,
    previous_owners: num(v.previous_owners),
    service_history: v.service_history,
    extra_notes: v.extra_notes,
    service_category_id: v.service_category_id,
    available_24_7: v.available_24_7,
    area_served: v.area_served,
    description: v.description,
    contact_override: v.use_contact && contacts.length ? contacts : null,
    feature_ids: v.feature_ids,
    photos: photoRefs(photos),
  };
}

/** The public page's data, built from the form, for the preview. */
export function toPreview(
  v: Values,
  photos: Photo[],
  lookups: Lookups,
  dealer: DealerOption | undefined,
  existing: AdminListing | null,
  autoTitle: string,
): ListingDetail {
  const vehicle = isVehicle(v.type);
  const brand = lookups.brands.find((b) => b.id === v.brand_id);
  const model = brand?.models.find((m) => m.id === v.model_id);
  const shown = photos.flatMap((p) =>
    p.thumb && p.full && p.width && p.height ? [{ full: p.full, thumb: p.thumb, medium: null, width: p.width, height: p.height }] : [],
  );
  const dealerContacts: ContactNumber[] = dealer
    ? [
        { phone: dealer.phone_1, call: dealer.phone_1_call === 1, whatsapp: dealer.phone_1_whatsapp === 1 },
        ...(dealer.phone_2 ? [{ phone: dealer.phone_2, call: dealer.phone_2_call === 1, whatsapp: dealer.phone_2_whatsapp === 1 }] : []),
      ].filter((c) => c.call || c.whatsapp)
    : [];
  const override = (toBody(v, []).contact_override ?? []).map((c) => ({ ...c, phone: normalizePhone(c.phone) ?? c.phone }));
  const contacts = override.length ? override : dealerContacts;
  const features = vehicle
    ? lookups.feature_groups
        .map((g) => ({ group: g.name, features: g.features.filter((f) => v.feature_ids.includes(f.id)).map((f) => f.name) }))
        .filter((g) => g.features.length)
    : [];
  const t = Date.now();
  const when = existing?.published_at ?? t;
  const text = (s: string) => s.trim() || null;
  return {
    stock_number: existing?.stock_number ?? "New",
    type: v.type,
    title: v.title.trim() || autoTitle || LISTING_TYPE_LABELS[v.type],
    variant: vehicle ? text(v.variant) : null,
    price: v.type === "rental" ? null : num(v.price),
    price_per_day: v.type === "rental" ? num(v.price_per_day) : null,
    year: vehicle ? num(v.year) : null,
    mileage_km: vehicle ? num(v.mileage_km) : null,
    transmission: vehicle ? v.transmission : null,
    fuel: vehicle ? v.fuel : null,
    available_24_7: v.type === "service" && v.available_24_7 ? 1 : 0,
    service_category:
      v.type === "service" || v.type === "parts_offer"
        ? ([...lookups.service_categories, ...lookups.part_categories].find((c) => c.id === v.service_category_id)?.name ?? null)
        : null,
    area_served: v.type === "service" ? text(v.area_served) : null,
    published_at: when,
    renewed_at: existing?.renewed_at ?? null,
    dealer_name: dealer?.name ?? "Choose a dealer",
    dealer_slug: dealer?.slug ?? "",
    whatsapp: contacts.find((c) => c.whatsapp)?.phone ?? null,
    thumb: shown[0]?.thumb ?? null,
    thumb_w: shown[0]?.width ?? null,
    thumb_h: shown[0]?.height ?? null,
    brand: vehicle ? (brand?.name ?? null) : null,
    model: vehicle ? (model?.name ?? null) : null,
    body_type: vehicle ? (lookups.body_types.find((b) => b.id === v.body_type_id)?.name ?? null) : null,
    engine_cc: vehicle ? num(v.engine_cc) : null,
    drive: vehicle ? v.drive : null,
    driving_side: vehicle ? v.driving_side : null,
    colour: vehicle ? text(v.colour) : null,
    condition: vehicle ? v.condition : null,
    previous_owners: vehicle ? num(v.previous_owners) : null,
    service_history: vehicle ? v.service_history : null,
    extra_notes: vehicle ? text(v.extra_notes) : null,
    description: text(v.description),
    photos: shown,
    features,
    contacts,
    dealer: { name: dealer?.name ?? "Choose a dealer", slug: dealer?.slug ?? "", type: dealer?.type ?? DEALER_FOR[v.type], location: dealer?.location ?? null },
  };
}
