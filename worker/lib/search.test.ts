// Public search (Phase 5): filters, sorting, paging, injection safety, and the
// URL reader shared with the list pages.
import { beforeEach, describe, expect, it } from "vitest";
import { DAY_MS } from "../../src/shared/constants";
import { asStockNumber, filtersToQuery, readFilters } from "../../src/shared/search";
import { filtersSchema } from "../../src/shared/search-schema";
import { fakeD1 } from "../test/fake-env";
import { facets, search } from "./search";

const NOW = Date.UTC(2026, 11, 10, 8, 0);
let db: ReturnType<typeof fakeD1>;
let n = 0;

function add(v: Partial<Record<string, unknown>> & { title: string }) {
  const s = `CF-${String(++n).padStart(5, "0")}`;
  const row: Record<string, unknown> = {
    type: "vehicle_sale", dealer_id: 1, price: 100000, year: 2018, mileage_km: 100000, transmission: "manual",
    fuel: "diesel", drive: "2wd", brand_id: 1, model_id: 1, status: "active", expires_at: NOW + 10 * DAY_MS,
    last_listed_at: NOW - n * 1000, ...v,
  };
  db.sqlite
    .prepare(
      `INSERT INTO listings (stock_number, type, dealer_id, title, price, price_per_day, year, mileage_km, transmission, fuel, drive, brand_id, model_id,
         status, published_at, last_listed_at, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
    )
    .run(...([s, row.type, row.dealer_id, row.title, row.price ?? null, row.price_per_day ?? null, row.year, row.mileage_km, row.transmission,
      row.fuel, row.drive, row.brand_id, row.model_id, row.status, row.last_listed_at, row.last_listed_at, row.expires_at] as never[]));
  return s;
}

beforeEach(() => {
  db = fakeD1();
  n = 0;
  db.sqlite.exec(`
    INSERT INTO dealers (id, slug, name, type, phone_1, created_at, updated_at) VALUES
      (1, 'kgosi', 'Kgosi Motors', 'car_dealer', '+26771234567', 0, 0),
      (2, 'gone', 'Gone Motors', 'car_dealer', '+26771234568', 0, 0);
    UPDATE dealers SET is_active = 0 WHERE id = 2;
  `);
  const toyota = db.sqlite.prepare("SELECT id FROM brands WHERE slug = 'toyota'").get() as { id: number };
  const hilux = db.sqlite.prepare("SELECT id FROM models WHERE slug = 'hilux' AND brand_id = ?").get(toyota.id) as { id: number };
  const nissan = db.sqlite.prepare("SELECT id FROM brands WHERE slug = 'nissan'").get() as { id: number };
  const navara = db.sqlite.prepare("SELECT id FROM models WHERE slug = 'navara' AND brand_id = ?").get(nissan.id) as { id: number };
  add({ title: "Toyota Hilux 2019", brand_id: toyota.id, model_id: hilux.id, price: 385000, year: 2019, mileage_km: 98000, drive: "4x4" });
  add({ title: "Toyota Hilux 2015", brand_id: toyota.id, model_id: hilux.id, price: 180000, year: 2015, mileage_km: 190000 });
  add({ title: "Nissan Navara 2017", brand_id: nissan.id, model_id: navara.id, price: 235000, year: 2017, transmission: "automatic" });
  add({ title: "Expired Hilux", brand_id: toyota.id, model_id: hilux.id, expires_at: NOW - 1 });
  add({ title: "Binned Hilux", brand_id: toyota.id, model_id: hilux.id, status: "expired" });
  add({ title: "Hilux from inactive dealer", brand_id: toyota.id, model_id: hilux.id, dealer_id: 2 });
  add({ title: "Hilux 50% off", brand_id: toyota.id, model_id: hilux.id, price: null });
  add({ title: "Rental Corolla", type: "rental", price: null, price_per_day: 450 });
  const ac = db.sqlite.prepare("SELECT id FROM features WHERE key = 'air-conditioning'").get() as { id: number };
  db.sqlite.prepare("INSERT INTO listing_features (listing_id, feature_id) VALUES (1, ?), (3, ?)").run(ac.id, ac.id);
});

const titles = async (f: Parameters<typeof search>[2], type: Parameters<typeof search>[1] = "vehicle_sale") =>
  (await search(db, type, f, NOW)).items.map((i) => i.title);

describe("public search", () => {
  it("shows only live adverts from active dealers, newest first", async () => {
    expect(await titles({})).toEqual(["Toyota Hilux 2019", "Toyota Hilux 2015", "Nissan Navara 2017", "Hilux 50% off"]);
  });

  it("matches every word, by title, brand or model, and stock numbers exactly", async () => {
    expect(await titles({ q: "toyota 2019" })).toEqual(["Toyota Hilux 2019"]);
    expect(await titles({ q: "navara" })).toEqual(["Nissan Navara 2017"]);
    expect(await titles({ q: "cf-2" })).toEqual(["Toyota Hilux 2015"]);
    expect(await titles({ q: "00003" })).toEqual(["Nissan Navara 2017"]);
  });

  it("treats LIKE wildcards and quotes as plain text", async () => {
    expect(await titles({ q: "50%" })).toEqual(["Hilux 50% off"]);
    expect(await titles({ q: "%" })).toEqual(["Hilux 50% off"]);
    expect(await titles({ q: "_" })).toEqual([]);
    expect(await titles({ q: "' OR 1=1 --" })).toEqual([]);
  });

  it("filters by brand, model, price, year, mileage, gearbox, drive and features", async () => {
    expect(await titles({ brand: "nissan" })).toEqual(["Nissan Navara 2017"]);
    expect(await titles({ brand: "toyota", model: "hilux", pmin: 200000 })).toEqual(["Toyota Hilux 2019"]);
    expect(await titles({ pmax: 200000 })).toEqual(["Toyota Hilux 2015"]);
    expect(await titles({ ymin: 2017, ymax: 2018 })).toEqual(["Nissan Navara 2017", "Hilux 50% off"]);
    expect(await titles({ kmmax: 150000 })).toEqual(["Toyota Hilux 2019", "Nissan Navara 2017", "Hilux 50% off"]);
    expect(await titles({ gear: "automatic" })).toEqual(["Nissan Navara 2017"]);
    expect(await titles({ drive: "4x4" })).toEqual(["Toyota Hilux 2019"]);
    expect(await titles({ f: "air-conditioning" })).toEqual(["Toyota Hilux 2019", "Nissan Navara 2017"]);
    expect(await titles({ f: "air-conditioning,diff-lock" })).toEqual([]);
  });

  it("sorts by price with unpriced adverts last, and by year and mileage", async () => {
    expect(await titles({ sort: "price_asc" })).toEqual(["Toyota Hilux 2015", "Nissan Navara 2017", "Toyota Hilux 2019", "Hilux 50% off"]);
    expect(await titles({ sort: "price_desc" })).toEqual(["Toyota Hilux 2019", "Nissan Navara 2017", "Toyota Hilux 2015", "Hilux 50% off"]);
    expect((await titles({ sort: "year_desc" }))[0]).toBe("Toyota Hilux 2019");
    expect((await titles({ sort: "km_asc" }))[0]).toBe("Toyota Hilux 2019");
  });

  it("uses the daily price for rentals and ignores filters a list doesn't offer", async () => {
    expect(await titles({ pmax: 500, sort: "price_asc" }, "rental")).toEqual(["Rental Corolla"]);
    expect(await titles({ ymin: 2030 }, "rental")).toEqual(["Rental Corolla"]);
  });

  it("pages 24 at a time with the full total", async () => {
    for (let i = 0; i < 30; i++) add({ title: `Filler ${i}` });
    const p1 = await search(db, "vehicle_sale", {}, NOW);
    const p2 = await search(db, "vehicle_sale", { page: 2 }, NOW);
    expect([p1.items.length, p2.items.length, p1.total, p2.total]).toEqual([24, 10, 34, 34]);
    expect(new Set([...p1.items, ...p2.items].map((i) => i.stock_number)).size).toBe(34);
  });

  it("never returns internal fields on cards", async () => {
    const [card] = (await search(db, "vehicle_sale", {}, NOW)).items;
    for (const k of ["id", "expires_at", "status", "contact_override", "dealer_id", "views"]) expect(card).not.toHaveProperty(k);
  });

  it("offers only filter options that have live adverts", async () => {
    const f = await facets(db, "vehicle_sale", NOW);
    expect(f.brands.map((b) => [b.value, b.count])).toEqual([["nissan", 1], ["toyota", 3]]);
    expect(f.models.toyota).toEqual([{ value: "hilux", label: "Hilux", count: 3 }]);
    expect(f.dealers.map((d) => d.value)).toEqual(["kgosi"]);
    expect(f.features.map((x) => [x.value, x.count])).toEqual([["air-conditioning", 2]]);
    expect(f.price).toEqual({ min: 180000, max: 385000 });
  });
});

describe("filters in the URL", () => {
  it("drops invalid or foreign values instead of failing", () => {
    const f = readFilters(new URLSearchParams("brand=toyota&pmin=abc&pmax=-5&sort=bogus&gear=automatic&cat=towing&page=0&q=%20hilux%20"), "vehicle_sale");
    expect(f).toEqual({ brand: "toyota", gear: "automatic", q: "hilux" });
  });

  it("drops a model without a brand and sorts a list doesn't offer", () => {
    expect(readFilters(new URLSearchParams("model=hilux&sort=km_asc"), "rental")).toEqual({});
  });

  it("writes a stable query, leaving out the defaults", () => {
    expect(filtersToQuery({ sort: "newest", page: 1, pmax: 200000, brand: "toyota" })).toBe("?brand=toyota&pmax=200000");
  });

  it("the client reader and the Worker schema agree", () => {
    const cases = ["pmin=100", "pmin=1e5", "pmin=-1", "ymin=1949", "ymin=2020", "f=a,b", "f=A", "h24=1", "h24=yes", "brand=Toyota", "page=201", "page=3"];
    for (const c of cases) {
      const params = new URLSearchParams(c);
      const client = readFilters(params, "vehicle_sale");
      const server = filtersSchema.safeParse(Object.fromEntries(params));
      const key = c.split("=")[0];
      if (key === "h24") continue; // not offered on vehicles; checked below
      expect([c, key in client]).toEqual([c, server.success]);
    }
    expect(filtersSchema.safeParse({ h24: "yes" }).success).toBe(false);
    expect(readFilters(new URLSearchParams("h24=1"), "service")).toEqual({ h24: "1" });
  });

  it("recognises stock numbers typed loosely", () => {
    expect(["CF-123", "cf00123", "123", "cf 123"].map(asStockNumber)).toEqual(["CF-00123", "CF-00123", "CF-00123", "CF-00123"]);
    expect(asStockNumber("hilux")).toBeNull();
  });
});
