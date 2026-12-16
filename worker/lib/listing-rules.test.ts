import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { imageInfo } from "./image-info";
import { applyType, listingInputSchema, vehicleTitle } from "../../src/shared/schemas/listing";
import { dealerInputSchema } from "../../src/shared/schemas/dealer";

const img = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#fc0" } });

describe("imageInfo", () => {
  it("reads lossy WebP", async () => {
    const buf = await img(1600, 1067).webp({ quality: 80 }).toBuffer();
    expect(imageInfo(new Uint8Array(buf))).toEqual({ type: "image/webp", ext: "webp", width: 1600, height: 1067 });
  });
  it("reads lossless WebP", async () => {
    const buf = await img(480, 320).webp({ lossless: true }).toBuffer();
    expect(imageInfo(new Uint8Array(buf))).toMatchObject({ type: "image/webp", width: 480, height: 320 });
  });
  it("reads extended WebP (alpha)", async () => {
    const buf = await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 0.5 } } }).webp().toBuffer();
    expect(imageInfo(new Uint8Array(buf))).toMatchObject({ type: "image/webp", width: 300, height: 200 });
  });
  it("reads baseline and progressive JPEG", async () => {
    const a = await img(1200, 900).jpeg().toBuffer();
    const b = await img(640, 480).jpeg({ progressive: true }).toBuffer();
    expect(imageInfo(new Uint8Array(a))).toEqual({ type: "image/jpeg", ext: "jpg", width: 1200, height: 900 });
    expect(imageInfo(new Uint8Array(b))).toMatchObject({ width: 640, height: 480 });
  });
  it("refuses PNG, SVG, HTML and truncated files", async () => {
    const png = await img(10, 10).png().toBuffer();
    expect(imageInfo(new Uint8Array(png))).toBeNull();
    expect(imageInfo(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(imageInfo(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
    expect(imageInfo(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
    expect(imageInfo(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBeNull();
  });
});

const base = { type: "vehicle_sale", dealer_id: 1, brand_id: 2, model_id: 3, price: 185000, photos: [{ upload: crypto.randomUUID() }] };

describe("listingInputSchema", () => {
  it("accepts the minimum vehicle advert", () => {
    const r = listingInputSchema.safeParse(base);
    expect(r.success).toBe(true);
    expect(r.data?.title).toBeNull();
    expect(r.data?.feature_ids).toEqual([]);
  });
  it("needs brand, model, price, a photo and a dealer for a vehicle", () => {
    const r = listingInputSchema.safeParse({ type: "vehicle_sale" });
    const paths = r.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["dealer_id", "brand_id", "model_id", "price", "photos"]));
  });
  it("needs a price per day for rentals, not a price", () => {
    expect(listingInputSchema.safeParse({ ...base, type: "rental" }).success).toBe(false);
    expect(listingInputSchema.safeParse({ ...base, type: "rental", price: null, price_per_day: 650 }).success).toBe(true);
  });
  it("needs a title and category for services, no photo", () => {
    expect(listingInputSchema.safeParse({ type: "service", dealer_id: 1 }).success).toBe(false);
    expect(listingInputSchema.safeParse({ type: "service", dealer_id: 1, title: "Mobile mechanic", service_category_id: 4 }).success).toBe(true);
  });
  it("needs a title and a category for parts, no photo", () => {
    expect(listingInputSchema.safeParse({ type: "parts_offer", dealer_id: 1, title: "Hilux spares" }).success).toBe(false);
    expect(listingInputSchema.safeParse({ type: "parts_offer", dealer_id: 1, title: "Hilux spares", service_category_id: 8 }).success).toBe(true);
  });
  it("keeps the category for parts and drops it for vehicles", () => {
    expect(applyType(listingInputSchema.parse({ type: "parts_offer", dealer_id: 1, title: "1KD engine", service_category_id: 7 })).service_category_id).toBe(7);
    const car = listingInputSchema.parse({ type: "vehicle_sale", dealer_id: 1, brand_id: 1, model_id: 1, price: 1, photos: [{ id: 1 }], service_category_id: 7 });
    expect(applyType(car).service_category_id).toBeNull();
  });
  it("trims text and turns blanks into null", () => {
    const r = listingInputSchema.parse({ ...base, variant: "  2.8 GD-6  ", colour: "   " });
    expect(r.variant).toBe("2.8 GD-6");
    expect(r.colour).toBeNull();
  });
  it("refuses bad numbers, enums and repeated photos", () => {
    expect(listingInputSchema.safeParse({ ...base, price: -1 }).success).toBe(false);
    expect(listingInputSchema.safeParse({ ...base, price: 1.5 }).success).toBe(false);
    expect(listingInputSchema.safeParse({ ...base, year: 1800 }).success).toBe(false);
    const next = new Date().getUTCFullYear() + 1;
    expect(listingInputSchema.safeParse({ ...base, year: next }).success).toBe(true);
    expect(listingInputSchema.safeParse({ ...base, year: next + 1 }).success).toBe(false);
    expect(listingInputSchema.safeParse({ ...base, fuel: "steam" }).success).toBe(false);
    expect(listingInputSchema.safeParse({ ...base, photos: [{ id: 5 }, { id: 5 }] }).success).toBe(false);
    expect(listingInputSchema.safeParse({ ...base, photos: [{ upload: "../../etc" }] }).success).toBe(false);
  });
  it("normalises different contact numbers and needs a switch on", () => {
    const r = listingInputSchema.parse({ ...base, contact_override: [{ phone: "71 234 567", call: true, whatsapp: false }] });
    expect(r.contact_override).toEqual([{ phone: "+26771234567", call: true, whatsapp: false }]);
    expect(listingInputSchema.safeParse({ ...base, contact_override: [{ phone: "71234567", call: false, whatsapp: false }] }).success).toBe(false);
  });
});

describe("applyType", () => {
  it("drops vehicle fields from a service", () => {
    const d = listingInputSchema.parse({ type: "service", dealer_id: 1, title: "Tyres", service_category_id: 2, year: 2019, brand_id: 3, feature_ids: [1] });
    const out = applyType(d);
    expect(out.year).toBeNull();
    expect(out.brand_id).toBeNull();
    expect(out.feature_ids).toEqual([]);
    expect(out.service_category_id).toBe(2);
  });
  it("drops service fields and per-day price from a sale", () => {
    const d = listingInputSchema.parse({ ...base, price_per_day: 400, area_served: "Tati", available_24_7: true });
    const out = applyType(d);
    expect(out.price_per_day).toBeNull();
    expect(out.area_served).toBeNull();
    expect(out.available_24_7).toBe(false);
  });
});

describe("vehicleTitle", () => {
  it("joins brand, model and year", () => {
    expect(vehicleTitle("Toyota", "Hilux", 2019)).toBe("Toyota Hilux 2019");
    expect(vehicleTitle("Toyota", "Hilux", null)).toBe("Toyota Hilux");
  });
});

describe("dealerInputSchema", () => {
  it("stores phones in E.164", () => {
    const d = dealerInputSchema.parse({ name: "Kgosi Motors", type: "car_dealer", phone_1: "71 234 567", phone_2: "" });
    expect(d.phone_1).toBe("+26771234567");
    expect(d.phone_2).toBeNull();
    expect(d.phone_1_call && d.phone_1_whatsapp).toBe(true);
  });
  it("refuses a number with no way to reach it", () => {
    const r = dealerInputSchema.safeParse({ name: "Kgosi Motors", type: "car_dealer", phone_1: "71234567", phone_1_call: false, phone_1_whatsapp: false });
    expect(r.success).toBe(false);
  });
  it("refuses a bad number", () => {
    expect(dealerInputSchema.safeParse({ name: "Kgosi Motors", type: "car_dealer", phone_1: "12" }).success).toBe(false);
  });
});
