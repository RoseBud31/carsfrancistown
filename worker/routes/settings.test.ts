// Settings, pages and lists API: permissions, validation, storage, audit and
// cache version bumps. Runs the real Hono routes against SQLite and a fake R2.
import { beforeEach, describe, expect, it } from "vitest";
import { adminApi } from "./admin";
import { cleanSiteAssets, pngInfo, safeSvg } from "./admin-settings";
import { fakeD1, fakeR2 } from "../test/fake-env";
import { loadSettings } from "../lib/site-settings";
import { headHtml, scriptJson } from "../lib/html-inject";
import { SETTINGS_DEFAULTS } from "../../src/shared/settings-defaults";

let env: { DB: ReturnType<typeof fakeD1>; BUCKET: ReturnType<typeof fakeR2>; ENVIRONMENT: string; OWNER_EMAIL: string; DEV_AUTH_EMAIL: string };
const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;

beforeEach(() => {
  env = { DB: fakeD1(), BUCKET: fakeR2(), ENVIRONMENT: "development", OWNER_EMAIL: "owner@example.com", DEV_AUTH_EMAIL: "owner@example.com" };
  env.DB.sqlite.exec("INSERT INTO users (email, name, role, is_active, created_at) VALUES ('owner@example.com', 'O', 'owner', 1, 0), ('staff@example.com', 'S', 'staff', 1, 0)");
});

type Init = { method?: string; body?: unknown; as?: "staff"; form?: FormData };
function call(path: string, init: Init = {}) {
  const headers: Record<string, string> = { origin: "http://localhost" };
  if (init.as === "staff") headers.cookie = "cf_dev_user=staff@example.com";
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  return adminApi.request(`http://localhost${path}`, { method: init.method ?? "GET", headers, body }, env, ctx);
}
const version = () => (env.DB.sqlite.prepare("SELECT value FROM app_meta WHERE key = 'settings_version'").get() as { value: number }).value;
const dataVersion = () => (env.DB.sqlite.prepare("SELECT value FROM app_meta WHERE key = 'data_version'").get() as { value: number }).value;
const audits = () => env.DB.sqlite.prepare("SELECT action, entity, entity_id, summary FROM audit_log ORDER BY id").all() as { action: string; summary: string }[];
const stored = (key: string) => {
  const r = env.DB.sqlite.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return r ? JSON.parse(r.value) : undefined;
};

function png(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}
const upload = (kind: string, bytes: Uint8Array, name = "x.png") => {
  const form = new FormData();
  form.append("kind", kind);
  form.append("file", new Blob([bytes.slice().buffer as ArrayBuffer]), name);
  return call("/settings/assets", { method: "POST", form });
};

describe("settings API", () => {
  it("returns defaults when nothing is saved", async () => {
    const r = await call("/settings");
    expect(r.status).toBe(200);
    const j = (await r.json()) as { values: typeof SETTINGS_DEFAULTS };
    expect(j.values.theme.primary).toBe("#ffcc00");
    expect(j.values.text.home.heroHeading).toBe(SETTINGS_DEFAULTS.text.home.heroHeading);
  });

  it("is Owner only, on every route", async () => {
    for (const [path, method] of [["/settings", "GET"], ["/settings/theme", "PUT"], ["/settings/theme", "DELETE"], ["/pages", "GET"], ["/lists", "GET"]] as const) {
      const r = await call(path, { method, as: "staff", body: method === "PUT" ? SETTINGS_DEFAULTS.theme : undefined });
      expect(r.status, `${method} ${path}`).toBe(403);
    }
  });

  it("saves a section, bumps the version and audits the changed fields", async () => {
    const v0 = version();
    const r = await call("/settings/theme", { method: "PUT", body: { ...SETTINGS_DEFAULTS.theme, primary: "#E63946", font: "inter" } });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { changed: string[] }).changed).toEqual(["primary", "font"]);
    expect(version()).toBe(v0 + 1);
    const { settings } = await loadSettings(env.DB);
    expect(settings.theme.primary).toBe("#e63946");
    expect(audits().at(-1)).toMatchObject({ action: "settings_change", entity_id: "theme", summary: "Theme and branding: changed primary, font" });
  });

  it("does nothing when nothing changed", async () => {
    const v0 = version();
    const r = await call("/settings/theme", { method: "PUT", body: SETTINGS_DEFAULTS.theme });
    expect(((await r.json()) as { changed: string[] }).changed).toEqual([]);
    expect(version()).toBe(v0);
    expect(audits()).toHaveLength(0);
  });

  it("rejects bad values with field messages", async () => {
    const bad = await call("/settings/theme", { method: "PUT", body: { ...SETTINGS_DEFAULTS.theme, primary: "red;}body{x" } });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { fields: Record<string, string> }).fields.primary).toMatch(/colour/);
    const asset = await call("/settings/theme", { method: "PUT", body: { ...SETTINGS_DEFAULTS.theme, logo: "listings/../x.svg" } });
    expect(asset.status).toBe(400);
    const tmpl = await call("/settings/text", { method: "PUT", body: { ...SETTINGS_DEFAULTS.text, whatsappTemplate: "Hi there" } });
    expect(tmpl.status).toBe(400);
    const link = await call("/settings/text", { method: "PUT", body: { ...SETTINGS_DEFAULTS.text, nav: [{ to: "javascript:alert(1)", label: "x", show: true }] } });
    expect(link.status).toBe(400);
    expect((await call("/settings/nope", { method: "PUT", body: {} })).status).toBe(404);
  });

  it("stores site text as only what differs from the defaults", async () => {
    const d = SETTINGS_DEFAULTS.text;
    const text = { ...d, home: { ...d.home, heroHeading: "Cars, bakkies and more in Francistown" } };
    const r = await call("/settings/text", { method: "PUT", body: text });
    expect(r.status).toBe(200);
    expect(stored("text")).toEqual({ home: { heroHeading: "Cars, bakkies and more in Francistown" } });
    const { settings } = await loadSettings(env.DB);
    expect(settings.text.home.heroHeading).toBe("Cars, bakkies and more in Francistown");
    expect(settings.text.labels.call).toBe(SETTINGS_DEFAULTS.text.labels.call);
  });

  it("normalises phone numbers", async () => {
    const r = await call("/settings/contact", { method: "PUT", body: { ...SETTINGS_DEFAULTS.contact, phone: "71 234 567", whatsapp: "+267 72 000 111" } });
    expect(r.status).toBe(200);
    expect(stored("contact")).toMatchObject({ phone: "+26771234567", whatsapp: "+26772000111" });
    const bad = await call("/settings/contact", { method: "PUT", body: { ...SETTINGS_DEFAULTS.contact, phone: "123" } });
    expect(bad.status).toBe(400);
  });

  it("resets a section to its defaults", async () => {
    await call("/settings/announcement", { method: "PUT", body: { show: true, text: "Closed on Monday", link: "", tone: "dark" } });
    const r = await call("/settings/announcement", { method: "DELETE" });
    expect(r.status).toBe(200);
    expect(stored("announcement")).toBeUndefined();
    expect(audits().at(-1)?.summary).toBe("Announcement bar: reset to default");
  });

  it("falls back to defaults if a stored row is damaged", async () => {
    env.DB.sqlite.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('theme', ?, 0)").run(JSON.stringify({ primary: "</style>" }));
    const { settings } = await loadSettings(env.DB);
    expect(settings.theme.primary).toBe("#ffcc00");
  });
});

describe("site images", () => {
  it("accepts a PNG icon of the right size and stores it under site/", async () => {
    const r = await upload("icon32", png(32, 32));
    expect(r.status).toBe(201);
    const { key } = (await r.json()) as { key: string };
    expect(key).toMatch(/^site\/icon32-[0-9a-f-]+\.png$/);
    expect(env.BUCKET.keys()).toContain(key);
  });

  it("refuses wrong sizes, wrong types and unsafe SVG", async () => {
    expect((await upload("icon32", png(64, 64))).status).toBe(400);
    expect((await upload("icon32", new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"), "x.svg")).status).toBe(415);
    expect((await upload("logo", new TextEncoder().encode("<svg><script>alert(1)</script></svg>"), "x.svg")).status).toBe(415);
    expect((await upload("logo", new TextEncoder().encode("<html>hi</html>"), "x.png")).status).toBe(415);
    expect((await upload("nope", png(10, 10))).status).toBe(400);
    expect(env.BUCKET.keys()).toEqual([]);
  });

  it("deletes images that are replaced or reset", async () => {
    const { key } = (await (await upload("logo", png(400, 100))).json()) as { key: string };
    await call("/settings/theme", { method: "PUT", body: { ...SETTINGS_DEFAULTS.theme, logo: key } });
    expect(env.BUCKET.keys()).toEqual([key]);
    await call("/settings/theme", { method: "DELETE" });
    expect(env.BUCKET.keys()).toEqual([]);
  });

  it("the nightly job removes old uploads nobody saved", async () => {
    const used = ((await (await upload("logo", png(400, 100))).json()) as { key: string }).key;
    await call("/settings/theme", { method: "PUT", body: { ...SETTINGS_DEFAULTS.theme, logo: used } });
    const stale = ((await (await upload("logo", png(400, 100))).json()) as { key: string }).key;
    const fresh = ((await (await upload("hero", png(1600, 900))).json()) as { key: string }).key;
    const old = new Date(Date.now() - 2 * 86_400_000);
    env.BUCKET.age(used, old);
    env.BUCKET.age(stale, old);
    expect(await cleanSiteAssets(env as unknown as Env, Date.now())).toBe(1);
    expect(env.BUCKET.keys().sort()).toEqual([fresh, used].sort());
  });

  it("pngInfo and safeSvg", () => {
    expect(pngInfo(png(180, 180))).toEqual({ width: 180, height: 180 });
    expect(pngInfo(new Uint8Array(40))).toBeNull();
    expect(safeSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z" fill="#fc0"/></svg>')).toBe(true);
    expect(safeSvg('<?xml version="1.0"?><svg><use href="#a"/></svg>')).toBe(true);
    for (const bad of [
      '<svg onload="x()"></svg>',
      '<svg><a href="javascript:x()"/></svg>',
      '<svg><image href="https://evil.example/x.png"/></svg>',
      '<svg><foreignObject><div/></foreignObject></svg>',
      '<!DOCTYPE svg [<!ENTITY x "y">]><svg/>',
      '<svg><style>@import url(https://x)</style></svg>',
      "<html><svg/></html>",
    ]) expect(safeSvg(bad), bad).toBe(false);
  });
});

describe("pages API", () => {
  const page = { title: "Delivery", body: "We deliver **anywhere** in Botswana.", meta_title: "", meta_description: "", is_published: true };

  it("creates, edits and deletes a page, auditing each step", async () => {
    const v0 = version();
    expect((await call("/pages", { method: "POST", body: { ...page, slug: "delivery" } })).status).toBe(201);
    expect((await call("/pages", { method: "POST", body: { ...page, slug: "delivery" } })).status).toBe(409);
    expect((await call("/pages", { method: "POST", body: { ...page, slug: "Bad Slug" } })).status).toBe(400);
    const put = await call("/pages/delivery", { method: "PUT", body: { ...page, title: "Delivery and collection", is_published: false } });
    expect(((await put.json()) as { changed: string[] }).changed).toEqual(["title", "unpublished"]);
    const got = (await (await call("/pages/delivery")).json()) as { item: { title: string; is_published: boolean } };
    expect(got.item).toMatchObject({ title: "Delivery and collection", is_published: false });
    expect((await call("/pages/delivery", { method: "DELETE" })).status).toBe(200);
    expect((await call("/pages/delivery", { method: "DELETE" })).status).toBe(404);
    expect(audits().map((a) => a.action)).toEqual(["page_create", "page_change", "page_delete"]);
    expect(version()).toBeGreaterThan(v0 + 2);
  });
});

describe("lists API", () => {
  type Lists = Record<string, { id: number; name: string; slug: string; parent_id: number | null; is_hidden: boolean; used: number }[]>;
  const lists = async () => (await (await call("/lists")).json()) as Lists;

  it("adds, renames (slug kept), hides and reorders", async () => {
    const d0 = dataVersion();
    const add = await call("/lists/body_types", { method: "POST", body: { name: "Hearse" } });
    expect(add.status).toBe(201);
    const { id } = (await add.json()) as { id: number };
    expect((await call("/lists/body_types", { method: "POST", body: { name: "hearse" } })).status).toBe(409);

    expect((await call(`/lists/body_types/${id}`, { method: "PATCH", body: { name: "Van" } })).status).toBe(200);
    expect((await call(`/lists/body_types/${id}`, { method: "PATCH", body: { hidden: true } })).status).toBe(200);
    let item = (await lists()).body_types.find((b) => b.id === id)!;
    expect(item).toMatchObject({ name: "Van", slug: "hearse", is_hidden: true });

    const ids = (await lists()).body_types.map((b) => b.id);
    const reversed = [...ids].reverse();
    expect((await call("/lists/body_types/order", { method: "PUT", body: { ids: reversed } })).status).toBe(200);
    expect((await lists()).body_types.map((b) => b.id)).toEqual(reversed);
    expect((await call("/lists/body_types/order", { method: "PUT", body: { ids: [999999] } })).status).toBe(400);
    expect((await call("/lists/models/order", { method: "PUT", body: { ids: [1] } })).status).toBe(404);

    item = (await lists()).body_types.find((b) => b.id === id)!;
    expect(dataVersion()).toBeGreaterThan(d0 + 2);
    expect(audits().map((a) => a.summary)).toEqual(["Added body type Hearse", "Body type: renamed Hearse to Van", "Body type: hid Van", "Reordered body types"]);
  });

  it("models and features need a parent that exists", async () => {
    const brand = (await lists()).brands[0];
    expect((await call("/lists/models", { method: "POST", body: { name: "Special" } })).status).toBe(400);
    expect((await call("/lists/models", { method: "POST", body: { name: "Special", parent_id: 999999 } })).status).toBe(400);
    expect((await call("/lists/models", { method: "POST", body: { name: "Special", parent_id: brand.id } })).status).toBe(201);
    const group = (await lists()).feature_groups[0];
    const f = await call("/lists/features", { method: "POST", body: { name: "Tow bar plus", parent_id: group.id } });
    expect(f.status).toBe(201);
    expect((await lists()).features.find((x) => x.name === "Tow bar plus")?.slug).toBe("tow-bar-plus");
    expect((await call("/lists/users", { method: "POST", body: { name: "x" } })).status).toBe(404);
  });
});

describe("HTML injection", () => {
  it("escapes JSON so it can't close the script block", () => {
    const out = scriptJson({ a: "</script><script>alert(1)</script>", b: "\u2028&" });
    expect(out).not.toMatch(/<|>|&|\u2028/);
    expect(JSON.parse(out)).toEqual({ a: "</script><script>alert(1)</script>", b: "\u2028&" });
  });

  it("puts the theme, font preload and settings in the head", async () => {
    const loaded = await loadSettings(env.DB);
    loaded.settings.theme = { ...loaded.settings.theme, primary: "#e63946", font: "poppins" };
    const html = headHtml(loaded);
    expect(html).toContain('<style id="site-theme">:root:root{--color-accent:#e63946');
    expect(html).toContain('href="/fonts/poppins-700.woff2" as="font"');
    expect(html).toContain('<script id="site-settings" type="application/json">');
    expect(html).not.toContain("instructions");
  });
});
