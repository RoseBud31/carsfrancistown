// Advert cards for the public API: the columns, joins and the copy that keeps
// internal fields (ids, expiry dates, notes) out of every response.
import type { ContactNumber, ListingCardData } from "../../src/shared/types";

// The WhatsApp number is the advert's override if set, else the dealer's
// first WhatsApp-enabled number.
export const CARD_COLUMNS = `
  l.stock_number, l.type, l.title, l.variant, l.price, l.price_per_day, l.year, l.mileage_km,
  l.transmission, l.fuel, l.available_24_7, sc.name AS service_category, l.area_served,
  l.published_at, l.renewed_at, l.contact_override,
  d.name AS dealer_name, d.slug AS dealer_slug,
  CASE WHEN d.phone_1_whatsapp = 1 THEN d.phone_1 WHEN d.phone_2_whatsapp = 1 THEN d.phone_2 END AS whatsapp,
  p.key_thumb AS thumb, p.width AS thumb_w, p.height AS thumb_h`;

export const CARD_JOINS = `
  JOIN dealers d ON d.id = l.dealer_id
  LEFT JOIN service_categories sc ON sc.id = l.service_category_id
  LEFT JOIN listing_photos p ON p.id = (
    SELECT id FROM listing_photos WHERE listing_id = l.id ORDER BY sort_order LIMIT 1)`;

/** A live advert: active, not past its expiry (even before the nightly job runs), from an active dealer. Binds one parameter: now. */
export const LIVE = `l.status = 'active' AND l.expires_at > ? AND d.is_active = 1`;

export type CardRow = ListingCardData & { contact_override: string | null };

const CARD_KEYS = [
  "stock_number", "type", "title", "variant", "price", "price_per_day", "year", "mileage_km", "transmission",
  "fuel", "available_24_7", "service_category", "area_served", "published_at", "renewed_at", "dealer_name",
  "dealer_slug", "whatsapp", "thumb", "thumb_w", "thumb_h",
] as const satisfies readonly (keyof ListingCardData)[];

/** Copies only public card fields. */
export function toCard(row: CardRow): ListingCardData {
  const card = Object.fromEntries(CARD_KEYS.map((k) => [k, row[k] ?? null])) as unknown as ListingCardData;
  card.available_24_7 = row.available_24_7 ?? 0;
  const override = parseContacts(row.contact_override);
  if (override) card.whatsapp = override.find((c) => c.whatsapp)?.phone ?? null;
  return card;
}

export function parseContacts(json: string | null | undefined): ContactNumber[] | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as ContactNumber[];
    return Array.isArray(v) && v.length ? v : null;
  } catch {
    return null;
  }
}

type DealerPhones = {
  phone_1: string;
  phone_1_call: number;
  phone_1_whatsapp: number;
  phone_2: string | null;
  phone_2_call: number;
  phone_2_whatsapp: number;
};

/** The dealer's numbers that can be called or WhatsApped. */
export function dealerContacts(d: DealerPhones): ContactNumber[] {
  return [
    { phone: d.phone_1, call: d.phone_1_call === 1, whatsapp: d.phone_1_whatsapp === 1 },
    ...(d.phone_2 ? [{ phone: d.phone_2, call: d.phone_2_call === 1, whatsapp: d.phone_2_whatsapp === 1 }] : []),
  ].filter((n) => n.call || n.whatsapp);
}
