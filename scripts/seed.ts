// Seeds the LOCAL D1 database and R2 bucket with sample data:
//   5 dealers (one of each type, two car dealers), ~30 adverts with placeholder
//   photos, an owner user and a staff user. A few adverts are expired (in the
//   bin) or expiring soon, so the lifecycle screens have something to show.
//
// Usage: npm run seed            (wipes previous sample data first)
// Requires migrations: npm run db:migrate:local  (or just: npm run setup)
//
// Uses wrangler's getPlatformProxy, which reads the same local state
// (.wrangler/state/v3) as `npm run dev`. Never touches remote resources.
import { getPlatformProxy } from "wrangler";
import sharp from "sharp";
import fs from "node:fs";
import { normalizePhone } from "../src/shared/phone";
import { slugify, stockNumber } from "../src/shared/format";
import { DAY_MS, LIFECYCLE_DEFAULTS, type ListingType, type DealerType } from "../src/shared/constants";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const devVars = readDevVars();
const OWNER_EMAIL = (devVars.OWNER_EMAIL || "owner@example.com").toLowerCase();
const STAFF_EMAIL = "staff@example.com";
const NOW = Date.now();

// Deterministic pseudo-random so re-seeding gives the same data.
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const between = (a: number, b: number) => Math.round(a + rand() * (b - a));

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------
type DealerSeed = {
  name: string; type: DealerType; phone1: string; phone2?: string; wa2?: boolean;
  location: string; address: string; about: string; notes?: string;
};

const DEALERS: DealerSeed[] = [
  { name: "Kgosi Motors", type: "car_dealer", phone1: "71 000 101", phone2: "241 0101", wa2: false, location: "Blue Jacket Street", address: "Plot 101, Blue Jacket Street, Francistown", about: "Quality used cars and bakkies, with finance options available.", notes: "Pays monthly by EFT. Contact: manager." },
  { name: "Tati Auto Sales", type: "car_dealer", phone1: "72 000 202", phone2: "73 000 202", wa2: true, location: "Light Industrial", address: "Plot 202, Light Industrial, Francistown", about: "Japanese imports and family cars at fair prices." },
  { name: "Northgate Car Hire", type: "rental_company", phone1: "74 000 303", location: "Airport Road", address: "Airport Road, Francistown", about: "Daily, weekly and monthly car hire. Airport drop-off available." },
  { name: "Ntshe Mechanics & Towing", type: "service_provider", phone1: "75 000 404", phone2: "76 000 404", wa2: true, location: "Monarch", address: "Monarch, Francistown", about: "24/7 breakdown help, towing and on-site repairs around Francistown." },
  { name: "Francistown Spares & Tyres", type: "parts_seller", phone1: "77 000 505", location: "Galo", address: "Galo Shopping Area, Francistown", about: "New and used spares, tyres and batteries for most makes." },
];

type VehicleSeed = { brand: string; model: string; variant?: string; body: string; year: number; price: number; km: number; trans: "manual" | "automatic"; fuel: "petrol" | "diesel" | "hybrid"; drive: "2wd" | "4x4" | "awd"; cc: number; colour: string };

const SALE_VEHICLES: VehicleSeed[] = [
  { brand: "toyota", model: "hilux", variant: "2.8 GD-6 Raider", body: "bakkie-double-cab", year: 2019, price: 385000, km: 98000, trans: "manual", fuel: "diesel", drive: "4x4", cc: 2755, colour: "White" },
  { brand: "toyota", model: "hilux", variant: "2.4 GD-6 SRX", body: "bakkie-single-cab", year: 2017, price: 215000, km: 156000, trans: "manual", fuel: "diesel", drive: "2wd", cc: 2393, colour: "Silver" },
  { brand: "toyota", model: "fortuner", variant: "2.8 GD-6 4x4 auto", body: "suv", year: 2020, price: 465000, km: 72000, trans: "automatic", fuel: "diesel", drive: "4x4", cc: 2755, colour: "Grey" },
  { brand: "toyota", model: "corolla", variant: "1.8 Prestige", body: "sedan", year: 2016, price: 145000, km: 121000, trans: "automatic", fuel: "petrol", drive: "2wd", cc: 1798, colour: "White" },
  { brand: "toyota", model: "vitz", body: "hatchback", year: 2014, price: 62000, km: 88000, trans: "automatic", fuel: "petrol", drive: "2wd", cc: 1298, colour: "Red" },
  { brand: "toyota", model: "land-cruiser", variant: "79 4.5 V8 double cab", body: "bakkie-double-cab", year: 2018, price: 720000, km: 110000, trans: "manual", fuel: "diesel", drive: "4x4", cc: 4461, colour: "Beige" },
  { brand: "toyota", model: "aqua", body: "hatchback", year: 2015, price: 78000, km: 95000, trans: "automatic", fuel: "hybrid", drive: "2wd", cc: 1496, colour: "Blue" },
  { brand: "nissan", model: "navara", variant: "2.5 dCi LE", body: "bakkie-double-cab", year: 2016, price: 235000, km: 142000, trans: "manual", fuel: "diesel", drive: "4x4", cc: 2488, colour: "Black" },
  { brand: "nissan", model: "np200", body: "bakkie-single-cab", year: 2018, price: 88000, km: 97000, trans: "manual", fuel: "petrol", drive: "2wd", cc: 1598, colour: "White" },
  { brand: "nissan", model: "x-trail", variant: "2.5 4x4 Acenta", body: "suv", year: 2017, price: 198000, km: 104000, trans: "automatic", fuel: "petrol", drive: "awd", cc: 2488, colour: "Silver" },
  { brand: "ford", model: "ranger", variant: "3.2 TDCi Wildtrak", body: "bakkie-double-cab", year: 2018, price: 365000, km: 118000, trans: "automatic", fuel: "diesel", drive: "4x4", cc: 3198, colour: "Orange" },
  { brand: "ford", model: "everest", variant: "2.0 BiTurbo Limited", body: "suv", year: 2021, price: 575000, km: 54000, trans: "automatic", fuel: "diesel", drive: "4x4", cc: 1996, colour: "Blue" },
  { brand: "volkswagen", model: "polo", variant: "1.0 TSI Comfortline", body: "hatchback", year: 2019, price: 168000, km: 61000, trans: "manual", fuel: "petrol", drive: "2wd", cc: 999, colour: "White" },
  { brand: "volkswagen", model: "amarok", variant: "2.0 BiTDI Highline", body: "bakkie-double-cab", year: 2017, price: 295000, km: 133000, trans: "automatic", fuel: "diesel", drive: "4x4", cc: 1968, colour: "Grey" },
  { brand: "isuzu", model: "d-max", variant: "250 Hi-Ride", body: "bakkie-extended-cab", year: 2020, price: 255000, km: 69000, trans: "manual", fuel: "diesel", drive: "2wd", cc: 2499, colour: "Red" },
  { brand: "mazda", model: "cx-5", variant: "2.0 Active", body: "suv", year: 2018, price: 215000, km: 82000, trans: "automatic", fuel: "petrol", drive: "2wd", cc: 1998, colour: "Red" },
  { brand: "honda", model: "fit", body: "hatchback", year: 2013, price: 58000, km: 112000, trans: "automatic", fuel: "petrol", drive: "2wd", cc: 1339, colour: "Silver" },
  { brand: "mercedes-benz", model: "c-class", variant: "C200 AMG Line", body: "sedan", year: 2017, price: 285000, km: 91000, trans: "automatic", fuel: "petrol", drive: "2wd", cc: 1991, colour: "Black" },
];

const RENTAL_VEHICLES: (VehicleSeed & { perDay: number })[] = [
  { brand: "toyota", model: "corolla", body: "sedan", year: 2021, price: 0, km: 40000, trans: "automatic", fuel: "petrol", drive: "2wd", cc: 1598, colour: "White", perDay: 450 },
  { brand: "toyota", model: "hilux", variant: "2.4 double cab", body: "bakkie-double-cab", year: 2022, price: 0, km: 35000, trans: "manual", fuel: "diesel", drive: "4x4", cc: 2393, colour: "White", perDay: 850 },
  { brand: "toyota", model: "quantum", variant: "14-seater", body: "minibus", year: 2020, price: 0, km: 90000, trans: "manual", fuel: "diesel", drive: "2wd", cc: 2494, colour: "White", perDay: 1200 },
  { brand: "volkswagen", model: "polo-vivo", body: "hatchback", year: 2022, price: 0, km: 28000, trans: "manual", fuel: "petrol", drive: "2wd", cc: 1398, colour: "Silver", perDay: 380 },
  { brand: "toyota", model: "fortuner", body: "suv", year: 2021, price: 0, km: 51000, trans: "automatic", fuel: "diesel", drive: "4x4", cc: 2755, colour: "Grey", perDay: 1100 },
];

const SERVICES = [
  { title: "24/7 breakdown mechanic", category: "mechanic", is247: true, area: "Francistown and surrounding villages", description: "Call any time, day or night. On-site diagnosis and repairs for petrol and diesel vehicles." },
  { title: "Towing and recovery", category: "towing", is247: true, area: "Francistown, Tati Siding, Tonota", description: "Flatbed towing for cars and bakkies. Accident recovery and long-distance towing on request." },
  { title: "Auto electrician", category: "auto-electrician", is247: false, area: "Francistown", description: "Wiring, alternators, starters, central locking and alarms." },
  { title: "Panel beating and spray painting", category: "panel-beating", is247: false, area: "Francistown", description: "Accident repairs, dent removal and full resprays. Insurance quotes welcome." },
];

const PARTS = [
  { title: "New tyres: all sizes in stock", photo: "parts-tyres", price: null, description: "Budget and premium tyres for cars, bakkies and SUVs. Fitting and balancing while you wait." },
  { title: "Toyota Hilux GD-6 spares", photo: "parts-spares", price: null, description: "Filters, brake pads, shocks, clutch kits and body parts for the Hilux GD-6 range." },
  { title: "Car batteries from P 950", photo: "parts-battery", price: 950, description: "Batteries for most vehicles with free testing and fitting." },
  { title: "Toyota 1KD-FTV 3.0 D-4D engine", photo: "parts-engine", photos: 2, price: 27500, description: "Used 3.0 D-4D diesel engine for the Hilux, Fortuner and Prado. Tested before sale and sold complete with injectors and turbo. Fitting can be arranged at our Galo workshop." },
];

const FEATURE_KEYS = ["air-conditioning", "power-steering", "central-locking", "electric-windows", "airbags", "abs", "bluetooth", "usb-aux", "alloy-wheels", "reverse-camera", "cruise-control", "tow-bar-tow-package", "canopy", "diff-lock", "leather-seats", "touchscreen", "parking-sensors"];

// ---------------------------------------------------------------------------
// Placeholder photos (SVG rendered to WebP by sharp; dev-only dependency)
// ---------------------------------------------------------------------------
const PALETTE = ["#f4d35e", "#90caf9", "#a5d6a7", "#ffab91", "#ce93d8", "#b0bec5", "#ffe082", "#80cbc4"];

function photoSvg(label: string, sub: string, kind: "car" | "bakkie" | "service" | "parts", hue: string, n: number) {
  const vehicle =
    kind === "bakkie"
      ? `<path d="M380 760 L380 610 L640 600 L760 470 L1020 470 L1080 600 L1260 610 L1260 760 Z" fill="#222" opacity=".85"/>`
      : kind === "car"
        ? `<path d="M360 760 L360 640 L520 610 L660 490 L980 490 L1110 610 L1250 640 L1250 760 Z" fill="#222" opacity=".85"/>`
        : kind === "service"
          ? `<path d="M700 420 a120 120 0 1 0 170 170 L1080 800 l60 -60 L930 530 a120 120 0 0 0 -170 -170 l70 70 -30 90 -90 30 z" fill="#222" opacity=".85"/>`
          : `<circle cx="800" cy="600" r="210" fill="none" stroke="#222" stroke-width="70" opacity=".85"/><circle cx="800" cy="600" r="70" fill="#222" opacity=".85"/>`;
  const wheels = kind === "car" || kind === "bakkie"
    ? `<circle cx="540" cy="770" r="80" fill="#111"/><circle cx="1080" cy="770" r="80" fill="#111"/><circle cx="540" cy="770" r="32" fill="#888"/><circle cx="1080" cy="770" r="32" fill="#888"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 1600 1200">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hue}"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>
  <rect width="1600" height="1200" fill="url(#g)"/>
  <rect y="850" width="1600" height="350" fill="#d9d4c7"/>
  ${vehicle}${wheels}
  <text x="800" y="200" font-family="Arial, sans-serif" font-size="84" font-weight="700" text-anchor="middle" fill="#111">${escapeXml(label)}</text>
  <text x="800" y="290" font-family="Arial, sans-serif" font-size="48" text-anchor="middle" fill="#333">${escapeXml(sub)}</text>
  <text x="800" y="1080" font-family="Arial, sans-serif" font-size="40" text-anchor="middle" fill="#555">Sample photo ${n}</text>
</svg>`;
}

// Real photos from scripts/fetch-seed-photos.mjs (Wikimedia Commons, openly
// licensed; credits in scripts/.seed-images/credits.json). Placeholders are
// drawn only for subjects with no downloaded photo.
const SEED_IMAGES = "scripts/.seed-images";
const PHOTO_ALIASES: Record<string, string> = {
  "volkswagen-polo-vivo": "volkswagen-polo",
  "toyota-land-cruiser": "toyota-land-cruiser-79",
  "service-panel-beating": "service-mechanic",
};

const photoUses = new Map<string, number>();

/** The real photos for a subject, rotated so two adverts of one model lead with different pictures. */
function realPhotos(key: string): string[] {
  const dir = `${SEED_IMAGES}/${PHOTO_ALIASES[key] ?? key}`;
  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".jpg")).sort().map((f) => `${dir}/${f}`);
  } catch {
    return [];
  }
  const used = photoUses.get(key) ?? 0;
  photoUses.set(key, used + 1);
  const start = files.length ? used % files.length : 0;
  return [...files.slice(start), ...files.slice(0, start)];
}

/** Same pipeline the dashboard uses in the browser: EXIF-rotate, 1600px long edge, WebP ~0.8, a 960px copy, 480px thumb. */
async function renderRealPhoto(file: string) {
  const base = sharp(file).rotate();
  const full = await base.clone().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
  const medium = await base.clone().resize({ width: 960, height: 960, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  const thumb = await base.clone().resize({ width: 480, height: 480, fit: "inside" }).webp({ quality: 75 }).toBuffer();
  return { full: full.data, medium, thumb, width: full.info.width, height: full.info.height };
}

async function renderPhoto(svg: string) {
  const base = sharp(Buffer.from(svg));
  const full = await base.clone().resize(1600, 1200).webp({ quality: 80 }).toBuffer();
  const medium = await base.clone().resize(960, 720).webp({ quality: 78 }).toBuffer();
  const thumb = await base.clone().resize(480, 360).webp({ quality: 75 }).toBuffer();
  return { full, medium, thumb, width: 1600, height: 1200 };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const { env, dispose } = await getPlatformProxy<Env>({ persist: true });
  const db = env.DB;
  const bucket = env.BUCKET;

  try {
    const hasSchema = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='listings'").first();
    if (!hasSchema) throw new Error("Tables not found. Run `npm run db:migrate:local` first.");

    console.log("Clearing previous sample data…");
    await clearBucket(bucket);
    await db.batch([
      db.prepare("DELETE FROM listing_features"),
      db.prepare("DELETE FROM listing_photos"),
      db.prepare("DELETE FROM listings"),
      db.prepare("DELETE FROM dealers"),
      db.prepare("DELETE FROM audit_log"),
      db.prepare("DELETE FROM users"),
      db.prepare("UPDATE app_meta SET value = 0 WHERE key = 'stock_counter'"),
      db.prepare("UPDATE app_meta SET value = value + 1 WHERE key = 'data_version'"),
    ]);

    // Users
    const ownerId = (await db.prepare("INSERT INTO users (email, name, role, is_active, created_at) VALUES (?, 'Site Owner', 'owner', 1, ?) RETURNING id").bind(OWNER_EMAIL, NOW).first<{ id: number }>())!.id;
    const staffId = (await db.prepare("INSERT INTO users (email, name, role, is_active, created_at) VALUES (?, 'Sample Staff', 'staff', 1, ?) RETURNING id").bind(STAFF_EMAIL, NOW).first<{ id: number }>())!.id;
    console.log(`Users: ${OWNER_EMAIL} (owner), ${STAFF_EMAIL} (staff)`);

    // Lookups
    const lookup = async (table: string, col = "slug") => {
      const { results } = await db.prepare(`SELECT id, ${col} AS k FROM ${table}`).all<{ id: number; k: string }>();
      return new Map(results.map((r) => [r.k, r.id]));
    };
    const brands = await lookup("brands");
    const bodies = await lookup("body_types");
    const cats = await lookup("service_categories");
    const features = await lookup("features", "key");
    const brandNames = new Map((await db.prepare("SELECT slug, name FROM brands").all<{ slug: string; name: string }>()).results.map((r) => [r.slug, r.name]));
    const modelRows = (await db.prepare("SELECT m.id, m.slug, m.name, b.slug AS brand FROM models m JOIN brands b ON b.id = m.brand_id").all<{ id: number; slug: string; name: string; brand: string }>()).results;
    const modelOf = (brand: string, model: string) => {
      const m = modelRows.find((r) => r.brand === brand && r.slug === model);
      if (!m) throw new Error(`Unknown model ${brand}/${model}`);
      return m;
    };

    // Dealers
    const dealerIds: Record<DealerType | "car_dealer_2", number> = {} as never;
    for (const d of DEALERS) {
      const row = await db
        .prepare(
          `INSERT INTO dealers (slug, name, type, phone_1, phone_1_whatsapp, phone_1_call, phone_2, phone_2_whatsapp, phone_2_call,
             location, address, about, is_active, internal_notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?) RETURNING id`,
        )
        .bind(slugify(d.name), d.name, d.type, normalizePhone(d.phone1), normalizePhone(d.phone2), d.wa2 ? 1 : 0, d.phone2 ? 1 : 0,
          d.location, d.address, d.about, d.notes ?? null, NOW - 60 * DAY_MS, NOW - 60 * DAY_MS)
        .first<{ id: number }>();
      if (d.type === "car_dealer" && dealerIds.car_dealer) dealerIds.car_dealer_2 = row!.id;
      else dealerIds[d.type] = row!.id;
    }
    console.log(`Dealers: ${DEALERS.length}`);

    let counter = 0;
    let photoCount = 0;
    // Advert positions (in insert order) that start in the expired bin, and
    // ones that expire within the next 5 days.
    const EXPIRED = new Set([5, 12, 27]);
    const EXPIRING_SOON = new Set([8, 20]);
    const lifecycleFor = (i: number, total: number) => {
      // Spread ages over the last 30 days.
      const ageDays = Math.round((i / total) * 30);
      let published = NOW - ageDays * DAY_MS - between(0, 8) * 3_600_000;
      let renewed: number | null = null;
      if (i % 7 === 3) { renewed = NOW - between(1, 6) * DAY_MS; }
      const listed = Math.max(published, renewed ?? 0);
      let expires = listed + LIFECYCLE_DEFAULTS.advertDays * DAY_MS;
      let status: "active" | "expired" = "active";
      let expiredAt: number | null = null;
      let purgeAt: number | null = null;
      if (EXPIRED.has(i)) {
        published = NOW - (38 + (i % 5)) * DAY_MS;
        renewed = null;
        expires = published + LIFECYCLE_DEFAULTS.advertDays * DAY_MS;
        status = "expired";
        expiredAt = expires;
        purgeAt = expiredAt + LIFECYCLE_DEFAULTS.graceDays * DAY_MS;
      } else if (EXPIRING_SOON.has(i)) {
        published = NOW - (31 + (i % 3)) * DAY_MS;
        renewed = null;
        expires = published + LIFECYCLE_DEFAULTS.advertDays * DAY_MS;
      }
      return { published, renewed, listed: Math.max(published, renewed ?? 0), expires, status, expiredAt, purgeAt };
    };

    async function insertListing(fields: Record<string, unknown>, photos: { key: string; label: string; sub: string; kind: Parameters<typeof photoSvg>[2]; count: number }, featureKeys: string[] = []) {
      counter++;
      const stock = stockNumber(counter);
      const cols = Object.keys(fields);
      const row = await db
        .prepare(`INSERT INTO listings (stock_number, ${cols.join(", ")}) VALUES (?, ${cols.map(() => "?").join(", ")}) RETURNING id`)
        .bind(stock, ...cols.map((k) => fields[k] ?? null))
        .first<{ id: number }>();
      const listingId = row!.id;

      const hue = PALETTE[counter % PALETTE.length];
      const stmts: D1PreparedStatement[] = [];
      const real = realPhotos(photos.key).slice(0, photos.count);
      const total = real.length || photos.count;
      for (let n = 1; n <= total; n++) {
        const img = real.length ? await renderRealPhoto(real[n - 1]) : await renderPhoto(photoSvg(photos.label, photos.sub, photos.kind, hue, n));
        const id = crypto.randomUUID();
        const keyFull = `listings/${listingId}/${id}-full.webp`;
        const keyThumb = `listings/${listingId}/${id}-thumb.webp`;
        const keyMedium = `listings/${listingId}/${id}-medium.webp`;
        await bucket.put(keyFull, img.full, { httpMetadata: { contentType: "image/webp" } });
        await bucket.put(keyMedium, img.medium, { httpMetadata: { contentType: "image/webp" } });
        await bucket.put(keyThumb, img.thumb, { httpMetadata: { contentType: "image/webp" } });
        stmts.push(db.prepare("INSERT INTO listing_photos (listing_id, key_full, key_thumb, key_medium, width, height, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(listingId, keyFull, keyThumb, keyMedium, img.width, img.height, n - 1));
        photoCount++;
      }
      for (const k of featureKeys) {
        const fid = features.get(k);
        if (fid) stmts.push(db.prepare("INSERT INTO listing_features (listing_id, feature_id) VALUES (?, ?)").bind(listingId, fid));
      }
      stmts.push(db.prepare("INSERT INTO audit_log (user_id, action, entity, entity_id, summary, created_at) VALUES (?, 'create', 'listing', ?, ?, ?)").bind(fields.created_by, listingId, `Seeded ${stock} ${fields.title}`, fields.created_at));
      if (stmts.length) await db.batch(stmts);
    }

    const total = SALE_VEHICLES.length + RENTAL_VEHICLES.length + SERVICES.length + PARTS.length;
    let i = 0;

    const vehicleFields = (v: VehicleSeed, type: ListingType, dealerId: number, lc: ReturnType<typeof lifecycleFor>) => {
      const model = modelOf(v.brand, v.model);
      const title = `${brandNames.get(v.brand)} ${model.name}${v.year ? ` ${v.year}` : ""}`;
      return {
        type, dealer_id: dealerId, title,
        brand_id: brands.get(v.brand), model_id: model.id, variant: v.variant ?? null, body_type_id: bodies.get(v.body),
        year: v.year, mileage_km: v.km, transmission: v.trans, fuel: v.fuel, engine_cc: v.cc, drive: v.drive,
        driving_side: "rhd", colour: v.colour, condition: "used", previous_owners: between(1, 3),
        service_history: pick(["full", "partial", "full"] as const),
        description: type === "rental" ? "Clean, well-maintained and serviced. Deposit and valid licence required." : rand() > 0.4 ? "Well looked after, drives perfectly. Viewing welcome. Finance can be arranged." : null,
        status: lc.status, published_at: lc.published, renewed_at: lc.renewed, last_listed_at: lc.listed, expires_at: lc.expires,
        expired_at: lc.expiredAt, purge_at: lc.purgeAt,
        views: between(0, 400),
        created_by: i % 2 ? staffId : ownerId, updated_by: i % 2 ? staffId : ownerId, created_at: lc.published, updated_at: lc.renewed ?? lc.published,
      };
    };

    for (const v of SALE_VEHICLES) {
      const lc = lifecycleFor(i, total);
      const dealerId = i % 3 === 0 ? dealerIds.car_dealer_2 : dealerIds.car_dealer;
      const f = vehicleFields(v, "vehicle_sale", dealerId, lc);
      const feats = FEATURE_KEYS.filter(() => rand() > 0.55);
      if (v.drive === "4x4" && v.body.startsWith("bakkie") && !feats.includes("diff-lock") && rand() > 0.4) feats.push("diff-lock");
      await insertListing({ ...f, price: v.price }, { key: `${v.brand}-${v.model}`, label: f.title, sub: v.variant ?? "", kind: v.body.startsWith("bakkie") ? "bakkie" : "car", count: 3 }, feats);
      i++;
    }
    for (const v of RENTAL_VEHICLES) {
      const lc = lifecycleFor(i, total);
      const f = vehicleFields(v, "rental", dealerIds.rental_company, lc);
      await insertListing({ ...f, price: null, price_per_day: v.perDay }, { key: `${v.brand}-${v.model}`, label: f.title, sub: `P ${v.perDay} / day`, kind: v.body.startsWith("bakkie") ? "bakkie" : "car", count: 2 }, ["air-conditioning", "bluetooth", "airbags", "abs"]);
      i++;
    }
    for (const s of SERVICES) {
      const lc = lifecycleFor(i, total);
      await insertListing({
        type: "service", dealer_id: dealerIds.service_provider, title: s.title, service_category_id: cats.get(s.category),
        available_24_7: s.is247 ? 1 : 0, area_served: s.area, description: s.description,
        status: lc.status, published_at: lc.published, renewed_at: lc.renewed, last_listed_at: lc.listed, expires_at: lc.expires,
        expired_at: lc.expiredAt, purge_at: lc.purgeAt, views: between(0, 200),
        created_by: ownerId, updated_by: ownerId, created_at: lc.published, updated_at: lc.published,
      }, { key: `service-${s.category}`, label: s.title, sub: s.is247 ? "Available 24/7" : "Francistown", kind: "service", count: 1 });
      i++;
    }
    for (const p of PARTS) {
      const lc = lifecycleFor(i, total);
      await insertListing({
        type: "parts_offer", dealer_id: dealerIds.parts_seller, title: p.title, price: p.price, description: p.description,
        service_category_id: cats.get(/engine/i.test(p.title) ? "engines" : "spare-parts"),
        status: lc.status, published_at: lc.published, renewed_at: lc.renewed, last_listed_at: lc.listed, expires_at: lc.expires,
        expired_at: lc.expiredAt, purge_at: lc.purgeAt, views: between(0, 150),
        created_by: staffId, updated_by: staffId, created_at: lc.published, updated_at: lc.published,
      }, { key: p.photo, label: p.title, sub: "Francistown Spares & Tyres", kind: "parts", count: p.photos ?? 1 });
      i++;
    }

    await db.prepare("UPDATE app_meta SET value = ? WHERE key = 'stock_counter'").bind(counter).run();

    // Three live vehicles with photos featured in the home page slideshow.
    await db
      .prepare(
        `UPDATE listings SET featured_at = ?1, featured_until = ?1 + ?2
          WHERE id IN (SELECT l.id FROM listings l WHERE l.type IN ('vehicle_sale', 'rental') AND l.status = 'active' AND l.expires_at > ?1
                         AND EXISTS (SELECT 1 FROM listing_photos p WHERE p.listing_id = l.id) ORDER BY l.price DESC LIMIT 3)`,
      )
      .bind(NOW, 14 * DAY_MS)
      .run();

    // Sample contact details (the Owner changes them under Settings, Contact).
    await db
      .prepare("INSERT INTO settings (key, value, updated_at) VALUES ('contact', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .bind(
        JSON.stringify({
          businessName: "Cars Francistown",
          phone: "+26771000999",
          phone2: "",
          whatsapp: "+26771000999",
          email: "hello@example.com",
          address: "Francistown, Botswana",
          mapUrl: "",
          hours: "Monday to Friday 8:00 to 17:00\nSaturday 8:00 to 13:00",
        }),
        NOW,
      )
      .run();

    const summary = await db
      .prepare("SELECT type, status, count(*) AS n FROM listings GROUP BY type, status ORDER BY type, status")
      .all<{ type: string; status: string; n: number }>();
    console.log(`Adverts: ${counter} (${photoCount} photos, ${photoCount * 2} R2 objects)`);
    for (const r of summary.results) console.log(`  ${r.type.padEnd(13)} ${r.status.padEnd(8)} ${r.n}`);
    console.log("Done.");
  } finally {
    await dispose();
  }
}

async function clearBucket(bucket: R2Bucket) {
  for (const prefix of ["listings/", "dealers/"]) {
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix, cursor, limit: 1000 });
      if (page.objects.length) await bucket.delete(page.objects.map((o) => o.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
}

function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function readDevVars(): Record<string, string> {
  try {
    const text = fs.readFileSync(".dev.vars", "utf8");
    return Object.fromEntries(
      text.split(/\r?\n/).filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
      }),
    );
  } catch {
    return {};
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
