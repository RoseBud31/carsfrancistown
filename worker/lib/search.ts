// Public search: filters → one parameterised WHERE clause. Values are always
// bound, never put into the SQL text; only fixed fragments are concatenated.
import type { ListingType } from "../../src/shared/constants";
import {
  FILTERS_BY_TYPE, KEY_FEATURES, SEARCH_PAGE_SIZE, SORTS_BY_TYPE, asStockNumber, featureList,
  type Facets, type FacetOption, type Filters, type Sort,
} from "../../src/shared/search";
import { CARD_COLUMNS, CARD_JOINS, LIVE, toCard, type CardRow } from "./cards";
import type { SearchResult } from "../../src/shared/types";

const SEARCH_JOINS = `${CARD_JOINS}
  LEFT JOIN brands b ON b.id = l.brand_id
  LEFT JOIN models m ON m.id = l.model_id
  LEFT JOIN body_types bt ON bt.id = l.body_type_id`;

/** LIKE pattern for a word, with %, _ and \ escaped (used with ESCAPE '\'). */
export function likeWord(w: string) {
  return `%${w.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

export function buildWhere(type: ListingType, input: Filters, now: number) {
  // Only filters this list offers count.
  const f: Filters = {};
  for (const k of FILTERS_BY_TYPE[type]) if (input[k] != null) (f as Record<string, unknown>)[k] = input[k];

  const where = [LIVE, "l.type = ?"];
  const args: unknown[] = [now, type];
  const add = (sql: string, ...values: unknown[]) => {
    where.push(sql);
    args.push(...values);
  };
  const priceCol = type === "rental" ? "l.price_per_day" : "l.price";

  if (f.q) {
    const stock = asStockNumber(f.q);
    if (stock) add("l.stock_number = ?", stock);
    else {
      // Every word must match somewhere in the advert.
      for (const w of f.q.split(/\s+/).filter(Boolean).slice(0, 6)) {
        const p = likeWord(w);
        add(
          `(l.title LIKE ? ESCAPE '\\' OR l.variant LIKE ? ESCAPE '\\' OR b.name LIKE ? ESCAPE '\\' OR m.name LIKE ? ESCAPE '\\'
            OR sc.name LIKE ? ESCAPE '\\' OR d.name LIKE ? ESCAPE '\\' OR l.description LIKE ? ESCAPE '\\')`,
          p, p, p, p, p, p, p,
        );
      }
    }
  }
  if (f.brand) add("b.slug = ?", f.brand);
  if (f.brand && f.model) add("m.slug = ?", f.model);
  if (f.body) add("bt.slug = ?", f.body);
  if (f.dealer) add("d.slug = ?", f.dealer);
  if (f.cat) add("sc.slug = ?", f.cat);
  if (f.area) add("l.area_served = ?", f.area);
  if (f.h24) add("l.available_24_7 = 1");
  if (f.pmin != null) add(`${priceCol} >= ?`, f.pmin);
  if (f.pmax != null) add(`${priceCol} <= ?`, f.pmax);
  if (f.ymin != null) add("l.year >= ?", f.ymin);
  if (f.ymax != null) add("l.year <= ?", f.ymax);
  if (f.kmmin != null) add("l.mileage_km >= ?", f.kmmin);
  if (f.kmmax != null) add("l.mileage_km <= ?", f.kmmax);
  if (f.gear) add("l.transmission = ?", f.gear);
  if (f.fuel) add("l.fuel = ?", f.fuel);
  if (f.drive) add("l.drive = ?", f.drive);
  const feats = featureList(f);
  if (feats.length) {
    add(
      `l.id IN (SELECT lf.listing_id FROM listing_features lf JOIN features fe ON fe.id = lf.feature_id
                 WHERE fe.key IN (${feats.map(() => "?").join(", ")}) GROUP BY lf.listing_id HAVING count(*) = ?)`,
      ...feats,
      feats.length,
    );
  }

  const sort: Sort = f.sort && SORTS_BY_TYPE[type].includes(f.sort) ? f.sort : "newest";
  const order = {
    newest: "l.last_listed_at DESC, l.id DESC",
    price_asc: `${priceCol} IS NULL, ${priceCol} ASC, l.last_listed_at DESC`,
    price_desc: `${priceCol} IS NULL, ${priceCol} DESC, l.last_listed_at DESC`,
    year_desc: "l.year IS NULL, l.year DESC, l.last_listed_at DESC",
    km_asc: "l.mileage_km IS NULL, l.mileage_km ASC, l.last_listed_at DESC",
  }[sort];

  return { where: where.join(" AND "), args, order, page: f.page ?? 1 };
}

export async function search(db: D1Database, type: ListingType, filters: Filters, now: number): Promise<SearchResult> {
  const { where, args, order, page } = buildWhere(type, filters, now);
  const size = SEARCH_PAGE_SIZE;
  const [rows, count] = await db.batch([
    db
      .prepare(`SELECT ${CARD_COLUMNS} FROM listings l ${SEARCH_JOINS} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .bind(...args, size, (page - 1) * size),
    db.prepare(`SELECT count(*) AS n FROM listings l ${SEARCH_JOINS} WHERE ${where}`).bind(...args),
  ]);
  return {
    items: (rows.results as CardRow[]).map(toCard),
    total: (count.results[0] as { n: number }).n,
    page,
    page_size: size,
  };
}

/** The filter options that have at least one live advert of this type, with counts. */
export async function facets(db: D1Database, type: ListingType, now: number): Promise<Facets> {
  const base = `FROM listings l JOIN dealers d ON d.id = l.dealer_id WHERE ${LIVE} AND l.type = ?`;
  const q = (sql: string, ...extra: unknown[]) => db.prepare(sql).bind(now, type, ...extra);
  const isVehicle = type === "vehicle_sale" || type === "rental";
  const priceCol = type === "rental" ? "l.price_per_day" : "l.price";

  const option = (col: string, label: string, join: string, group: string, orderBy = "label") =>
    q(`SELECT ${col} AS value, ${label} AS label, count(*) AS count FROM listings l JOIN dealers d ON d.id = l.dealer_id ${join}
        WHERE ${LIVE} AND l.type = ? GROUP BY ${group} ORDER BY ${orderBy}`);

  const [brands, models, bodies, dealers, cats, areas, gears, fuels, drives, feats, ranges, h24] = await db.batch([
    option("b.slug", "b.name", "JOIN brands b ON b.id = l.brand_id", "b.id"),
    q(`SELECT b.slug AS brand, m.slug AS value, m.name AS label, count(*) AS count
         FROM listings l JOIN dealers d ON d.id = l.dealer_id JOIN brands b ON b.id = l.brand_id JOIN models m ON m.id = l.model_id
        WHERE ${LIVE} AND l.type = ? GROUP BY m.id ORDER BY m.name`),
    option("bt.slug", "bt.name", "JOIN body_types bt ON bt.id = l.body_type_id", "bt.id", "bt.sort_order, bt.name"),
    option("d.slug", "d.name", "", "d.id"),
    // Every visible category of this kind, empty ones too, so a new category
    // (e.g. Engines) has its page before its first advert. Hidden categories
    // still show while they have live adverts.
    db
      .prepare(
        `SELECT sc.slug AS value, sc.name AS label, count(l.id) AS count
           FROM service_categories sc
           LEFT JOIN (listings l JOIN dealers d ON d.id = l.dealer_id)
                  ON l.service_category_id = sc.id AND ${LIVE} AND l.type = ?
          WHERE sc.kind = ?
          GROUP BY sc.id HAVING sc.is_hidden = 0 OR count(l.id) > 0
          ORDER BY sc.sort_order, sc.name`,
      )
      .bind(now, type, type === "parts_offer" ? "parts" : "service"),
    option("l.area_served", "l.area_served", "", "l.area_served HAVING l.area_served IS NOT NULL AND l.area_served <> ''"),
    option("l.transmission", "l.transmission", "", "l.transmission HAVING l.transmission IS NOT NULL"),
    option("l.fuel", "l.fuel", "", "l.fuel HAVING l.fuel IS NOT NULL"),
    option("l.drive", "l.drive", "", "l.drive HAVING l.drive IS NOT NULL"),
    q(`SELECT fe.key AS value, fe.name AS label, count(*) AS count
         FROM listings l JOIN dealers d ON d.id = l.dealer_id
         JOIN listing_features lf ON lf.listing_id = l.id JOIN features fe ON fe.id = lf.feature_id
        WHERE ${LIVE} AND l.type = ? AND fe.key IN (${KEY_FEATURES.map(() => "?").join(", ")})
        GROUP BY fe.id ORDER BY fe.sort_order`, ...KEY_FEATURES),
    q(`SELECT min(${priceCol}) AS pmin, max(${priceCol}) AS pmax, min(l.year) AS ymin, max(l.year) AS ymax,
              min(l.mileage_km) AS kmin, max(l.mileage_km) AS kmax ${base}`),
    q(`SELECT count(*) AS n ${base} AND l.available_24_7 = 1`),
  ]);

  const opts = (r: D1Result) => r.results as unknown as FacetOption[];
  const byBrand: Record<string, FacetOption[]> = {};
  for (const m of models.results as unknown as (FacetOption & { brand: string })[]) {
    (byBrand[m.brand] ??= []).push({ value: m.value, label: m.label, count: m.count });
  }
  const r = ranges.results[0] as Record<string, number | null>;
  const range = (min: number | null, max: number | null) => (min != null && max != null ? { min, max } : null);

  return {
    brands: isVehicle ? opts(brands) : [],
    models: isVehicle ? byBrand : {},
    bodies: type === "vehicle_sale" ? opts(bodies) : [],
    dealers: opts(dealers),
    categories: type === "service" || type === "parts_offer" ? opts(cats) : [],
    areas: type === "service" ? opts(areas) : [],
    gears: isVehicle ? opts(gears) : [],
    fuels: type === "vehicle_sale" ? opts(fuels) : [],
    drives: type === "vehicle_sale" ? opts(drives) : [],
    features: type === "vehicle_sale" ? opts(feats) : [],
    price: type === "service" ? null : range(r.pmin, r.pmax),
    year: type === "vehicle_sale" ? range(r.ymin, r.ymax) : null,
    km: type === "vehicle_sale" ? range(r.kmin, r.kmax) : null,
    h24: type === "service" ? (h24.results[0] as { n: number }).n : 0,
  };
}
