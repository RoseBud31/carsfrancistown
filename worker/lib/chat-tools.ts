// The chat assistant's tools (brief 12): search live adverts and look up a
// dealer. The model's arguments are untrusted input: they are checked with Zod
// and only ever bound as query parameters. Only live adverts and active
// dealers are returned, so the assistant can only talk about real ones.
import { z } from "zod";
import { DEALER_TYPE_LABELS, LISTING_TYPE_PATH, type DealerType, type ListingType } from "../../src/shared/constants";
import { formatMileage, formatPrice, formatPricePerDay } from "../../src/shared/format";
import type { ChatCard } from "../../src/shared/chat";
import type { ToolSpec } from "./ai";
import { CARD_COLUMNS, CARD_JOINS, LIVE, dealerContacts, toCard, type CardRow } from "./cards";
import { likeWord } from "./search";
import { asStockNumber } from "../../src/shared/search";

const MAX_RESULTS = 6;

export const CHAT_TOOLS: ToolSpec[] = [
  {
    type: "function",
    function: {
      name: "search_listings",
      description:
        "Search the live adverts on the site. Use it for every question about what is for sale or hire, prices, services or parts. Leave out filters the visitor did not ask for.",
      parameters: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["vehicle_sale", "rental", "service", "parts_offer"],
            description: "vehicle_sale: cars, bakkies and other vehicles for sale. rental: car hire. service: mechanics, towing, tyres, panel beating and other services. parts_offer: engines and spare parts.",
          },
          brand: { type: "string", description: "Vehicle make, e.g. Toyota" },
          model: { type: "string", description: "Vehicle model, e.g. Hilux" },
          body: { type: "string", description: "Body type, e.g. bakkie, SUV, sedan, hatchback, minibus" },
          min_price: { type: "number", description: "Lowest price in pula (per day for rentals)" },
          max_price: { type: "number", description: "Highest price in pula (per day for rentals)" },
          service_category: { type: "string", description: "For services, e.g. towing, mechanic, tyres; for parts, e.g. engines, spare parts" },
          dealer: { type: "string", description: "Dealer or business name" },
          open_24_7: { type: "boolean", description: "Only services available 24/7" },
          text: { type: "string", description: "Other words to look for, e.g. diesel, automatic, or a stock number like CF-00012" },
        },
        required: ["type"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_dealer",
      description: "Look up a dealer or business on the site by name: where they are, what they do, their phone numbers and how many live adverts they have.",
      parameters: {
        type: "object",
        properties: { name: { type: "string", description: "The dealer's name, or part of it" } },
        required: ["name"],
      },
    },
  },
];

// Models sometimes send null for an unused filter, or a number as a string.
const optText = z.preprocess((v) => (v == null || v === "" ? undefined : v), z.string().trim().max(60).optional());
const optPrice = z.preprocess(
  (v) => (v == null || v === "" ? undefined : typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : v),
  z.number().finite().min(0).max(100_000_000).optional(),
);
const TYPE_ALIASES: Record<string, ListingType> = {
  vehicle: "vehicle_sale", vehicles: "vehicle_sale", car: "vehicle_sale", cars: "vehicle_sale", sale: "vehicle_sale",
  rentals: "rental", hire: "rental", services: "service", parts: "parts_offer", part: "parts_offer", engine: "parts_offer", engines: "parts_offer", spares: "parts_offer",
};

const searchArgs = z.object({
  type: z.preprocess(
    (v) => (typeof v === "string" ? (TYPE_ALIASES[v.toLowerCase()] ?? v.toLowerCase()) : v),
    z.enum(["vehicle_sale", "rental", "service", "parts_offer"]),
  ),
  brand: optText,
  model: optText,
  body: optText,
  min_price: optPrice,
  max_price: optPrice,
  service_category: optText,
  dealer: optText,
  open_24_7: z.preprocess((v) => v === true || v === "true", z.boolean()).optional(),
  text: optText,
});

const dealerArgs = z.object({ name: z.string().trim().min(1).max(60) });

/** Body words people use that the lists call something else. */
const BODY_ALIASES: Record<string, string> = { pickup: "bakkie", "pick-up": "bakkie", "pick up": "bakkie", ute: "bakkie", van: "panel van", kombi: "minibus", combi: "minibus", saloon: "sedan" };

export function advertPath(type: ListingType, stock: string) {
  return `/${LISTING_TYPE_PATH[type]}/${stock}`;
}

function cardPrice(c: { type: ListingType; price: number | null; price_per_day: number | null }) {
  return c.type === "rental" ? formatPricePerDay(c.price_per_day) || null : formatPrice(c.price) || null;
}

export interface ToolContext {
  db: D1Database;
  now: number;
  /** Every advert a tool returned, by stock number, for linking the reply. */
  cards: Map<string, ChatCard>;
}

async function searchListings(raw: unknown, ctx: ToolContext) {
  const parsed = searchArgs.safeParse(raw);
  if (!parsed.success) return { error: "Invalid search. Use type plus optional filters." };
  const a = parsed.data;
  const where = [LIVE, "l.type = ?"];
  const args: unknown[] = [ctx.now, a.type];
  const add = (sql: string, ...v: unknown[]) => {
    where.push(sql);
    args.push(...v);
  };
  const like = (col: string, v: string) => add(`${col} LIKE ? ESCAPE '\\'`, likeWord(v));
  const priceCol = a.type === "rental" ? "l.price_per_day" : "l.price";

  if (a.brand) like("b.name", a.brand);
  if (a.model) add(`(m.name LIKE ? ESCAPE '\\' OR l.title LIKE ? ESCAPE '\\')`, likeWord(a.model), likeWord(a.model));
  if (a.body) like("bt.name", BODY_ALIASES[a.body.toLowerCase()] ?? a.body.replace(/s$/i, ""));
  if (a.min_price != null) add(`${priceCol} >= ?`, a.min_price);
  if (a.max_price != null) add(`${priceCol} <= ?`, a.max_price);
  if (a.service_category) add(`(sc.name LIKE ? ESCAPE '\\' OR l.title LIKE ? ESCAPE '\\')`, likeWord(a.service_category), likeWord(a.service_category));
  if (a.dealer) like("d.name", a.dealer);
  if (a.open_24_7) add("l.available_24_7 = 1");
  if (a.text) {
    const stock = asStockNumber(a.text);
    if (stock) add("l.stock_number = ?", stock);
    else
      for (const w of a.text.split(/\s+/).filter(Boolean).slice(0, 4)) {
        const p = likeWord(w);
        add(
          `(l.title LIKE ? ESCAPE '\\' OR l.variant LIKE ? ESCAPE '\\' OR l.fuel LIKE ? ESCAPE '\\' OR l.transmission LIKE ? ESCAPE '\\' OR l.drive LIKE ? ESCAPE '\\' OR l.description LIKE ? ESCAPE '\\')`,
          p, p, p, p, p, p,
        );
      }
  }

  const from = `FROM listings l ${CARD_JOINS}
    LEFT JOIN brands b ON b.id = l.brand_id
    LEFT JOIN models m ON m.id = l.model_id
    LEFT JOIN body_types bt ON bt.id = l.body_type_id
    WHERE ${where.join(" AND ")}`;
  const order = a.max_price != null || a.min_price != null ? `${priceCol} IS NULL, ${priceCol} ASC` : "l.last_listed_at DESC";
  const [rows, count] = await ctx.db.batch([
    ctx.db.prepare(`SELECT ${CARD_COLUMNS} ${from} ORDER BY ${order} LIMIT ?`).bind(...args, MAX_RESULTS),
    ctx.db.prepare(`SELECT count(*) AS n ${from}`).bind(...args),
  ]);

  const adverts = (rows.results as CardRow[]).map((row) => {
    const c = toCard(row);
    const price = cardPrice(c);
    ctx.cards.set(c.stock_number, {
      stock_number: c.stock_number,
      title: c.title,
      price,
      dealer: c.dealer_name,
      url: advertPath(c.type, c.stock_number),
      whatsapp: c.whatsapp,
    });
    return {
      stock_number: c.stock_number,
      title: [c.title, c.variant].filter(Boolean).join(" "),
      price: price ?? "Price on request",
      year: c.year ?? undefined,
      mileage: c.mileage_km != null ? formatMileage(c.mileage_km) : undefined,
      transmission: c.transmission ?? undefined,
      fuel: c.fuel ?? undefined,
      service: c.service_category ?? undefined,
      area: c.area_served ?? undefined,
      open_24_7: c.type === "service" ? c.available_24_7 === 1 : undefined,
      dealer: c.dealer_name,
    };
  });
  const total = (count.results[0] as { n: number }).n;
  return { total, shown: adverts.length, adverts };
}

type DealerRow = {
  slug: string;
  name: string;
  type: DealerType;
  location: string | null;
  address: string | null;
  about: string | null;
  phone_1: string;
  phone_1_call: number;
  phone_1_whatsapp: number;
  phone_2: string | null;
  phone_2_call: number;
  phone_2_whatsapp: number;
  live: number;
};

async function getDealer(raw: unknown, ctx: ToolContext) {
  const parsed = dealerArgs.safeParse(raw);
  if (!parsed.success) return { error: "Give the dealer's name." };
  const { results } = await ctx.db
    .prepare(
      `SELECT d.slug, d.name, d.type, d.location, d.address, d.about,
              d.phone_1, d.phone_1_call, d.phone_1_whatsapp, d.phone_2, d.phone_2_call, d.phone_2_whatsapp,
              (SELECT count(*) FROM listings l WHERE l.dealer_id = d.id AND l.status = 'active' AND l.expires_at > ?) AS live
         FROM dealers d WHERE d.is_active = 1 AND d.name LIKE ? ESCAPE '\\' ORDER BY d.name LIMIT 3`,
    )
    .bind(ctx.now, likeWord(parsed.data.name))
    .all<DealerRow>();
  if (!results.length) return { found: 0, dealers: [] };
  return {
    found: results.length,
    dealers: results.map((d) => ({
      name: d.name,
      kind: DEALER_TYPE_LABELS[d.type],
      location: d.location ?? undefined,
      address: d.address ?? undefined,
      about: d.about ? d.about.slice(0, 300) : undefined,
      phones: dealerContacts(d).map((n) => ({ number: n.phone, call: n.call, whatsapp: n.whatsapp })),
      live_adverts: d.live,
      page: `/dealers/${d.slug}`,
    })),
  };
}

/** Runs one tool call and returns what goes back to the model (JSON text). */
export async function runTool(name: string, argsJson: string, ctx: ToolContext): Promise<string> {
  let args: unknown;
  try {
    args = argsJson ? JSON.parse(argsJson) : {};
  } catch {
    return JSON.stringify({ error: "Arguments were not valid JSON." });
  }
  const result =
    name === "search_listings" ? await searchListings(args, ctx) : name === "get_dealer" ? await getDealer(args, ctx) : { error: `No tool called ${name}.` };
  return JSON.stringify(result);
}
