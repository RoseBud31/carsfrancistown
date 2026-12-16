// Engines & parts categories, the dashboard visitor counter and the AI key the
// Owner adds in the dashboard. Runs the real Hono routes against SQLite with
// the migrations applied; the AI provider is faked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminApi } from "./admin";
import { publicApi } from "./public";
import { chatApi } from "./chat";
import { sitemapEntries } from "./seo-files";
import { fakeD1 } from "../test/fake-env";
import { facets, search } from "../lib/search";
import { aiConfig, decryptSecret, encryptSecret } from "../lib/ai-key";
import { forgetSettings, loadSettings } from "../lib/site-settings";
import { buildPage } from "../lib/seo-page";
import { SETTINGS_DEFAULTS } from "../../src/shared/settings-defaults";
import { botswanaDay } from "../../src/shared/format";

const DAY = 86_400_000;
const DATA_KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i + 1)));
let env: Record<string, unknown> & { DB: ReturnType<typeof fakeD1> };
const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;
const sql = () => env.DB.sqlite;
const catId = (slug: string) => (sql().prepare("SELECT id FROM service_categories WHERE slug = ?").get(slug) as { id: number }).id;

beforeEach(() => {
  env = {
    DB: fakeD1(),
    ENVIRONMENT: "development",
    OWNER_EMAIL: "owner@example.com",
    DEV_AUTH_EMAIL: "owner@example.com",
    DATA_KEY,
    AI_BASE_URL: "https://env-ai.test/v1",
    AI_MODEL: "env-model",
    AI_API_KEY: "",
  };
  sql().exec(`
    INSERT INTO users (email, name, role, is_active, created_at) VALUES ('owner@example.com', 'Neo', 'owner', 1, 0), ('staff@example.com', 'S', 'staff', 1, 0);
    INSERT INTO dealers (id, slug, name, type, phone_1, created_at, updated_at) VALUES (1, 'spares', 'Francistown Spares', 'parts_seller', '+26771234567', 0, 0);
  `);
  forgetSettings();
});
afterEach(() => vi.unstubAllGlobals());

type Init = { method?: string; body?: unknown; as?: "staff" };
function call(path: string, init: Init = {}) {
  const headers: Record<string, string> = { origin: "http://localhost" };
  if (init.as === "staff") headers.cookie = "cf_dev_user=staff@example.com";
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return adminApi.request(
    `http://localhost${path}`,
    { method: init.method ?? "GET", headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) },
    env,
    ctx,
  );
}

function part(stock: string, title: string, cat: string | null) {
  sql()
    .prepare(
      `INSERT INTO listings (stock_number, type, dealer_id, title, service_category_id, status, published_at, last_listed_at, expires_at, created_at, updated_at)
       VALUES (?, 'parts_offer', 1, ?, ?, 'active', 0, 0, ?, 0, 0)`,
    )
    .run(stock, title, cat ? catId(cat) : null, Date.now() + 30 * DAY);
}

describe("engines & parts categories", () => {
  it("start with Engines and Spare parts, apart from the service categories", async () => {
    const r = await call("/lists");
    const lists = (await r.json()) as Record<string, { slug: string; name: string }[]>;
    expect(lists.part_categories.map((c) => c.name)).toEqual(["Engines", "Spare parts"]);
    expect(lists.service_categories.map((c) => c.slug)).not.toContain("engines");
    const lookups = (await (await call("/listings/lookups")).json()) as { part_categories: { name: string }[]; service_categories: { name: string }[] };
    expect(lookups.part_categories.map((c) => c.name)).toEqual(["Engines", "Spare parts"]);
    expect(lookups.service_categories.map((c) => c.name)).not.toContain("Engines");
  });

  it("can be added by the Owner, not staff, and show on the parts page straight away", async () => {
    expect((await call("/lists/part_categories", { method: "POST", body: { name: "Gearboxes" }, as: "staff" })).status).toBe(403);
    expect((await call("/lists/part_categories", { method: "POST", body: { name: "Gearboxes" } })).status).toBe(201);
    expect(sql().prepare("SELECT kind, sort_order FROM service_categories WHERE slug = 'gearboxes'").get()).toEqual({ kind: "parts", sort_order: 30 });
    // Empty categories are listed too, so each has its page before its first advert.
    const fx = await facets(env.DB, "parts_offer", Date.now());
    expect(fx.categories).toEqual([
      { value: "engines", label: "Engines", count: 0 },
      { value: "spare-parts", label: "Spare parts", count: 0 },
      { value: "gearboxes", label: "Gearboxes", count: 0 },
    ]);
    expect((await facets(env.DB, "service", Date.now())).categories.map((c) => c.value)).not.toContain("gearboxes");
  });

  it("filter the parts list, and a parts advert can't take a service category", async () => {
    part("CF-90001", "Toyota 1KD engine", "engines");
    part("CF-90002", "Hilux brake pads", "spare-parts");
    const now = Date.now();
    expect((await search(env.DB, "parts_offer", { cat: "engines" }, now)).items.map((i) => [i.title, i.service_category])).toEqual([["Toyota 1KD engine", "Engines"]]);
    expect((await facets(env.DB, "parts_offer", now)).categories.map((c) => c.count)).toEqual([1, 1]);

    const advert = { type: "parts_offer", dealer_id: 1, title: "Gearbox", photos: [] };
    const wrong = await call("/listings", { method: "POST", body: { ...advert, service_category_id: catId("towing") } });
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { fields: Record<string, string> }).fields.service_category_id).toBe("Choose the category again");
    expect((await call("/listings", { method: "POST", body: { ...advert, service_category_id: catId("engines") } })).status).toBe(201);
  });

  it("are pages of their own for search engines", async () => {
    part("CF-90001", "Toyota 1KD engine", "engines");
    const api = async (path: string) => {
      const r = await publicApi.request(`http://localhost${path.replace(/^\/api\/public/, "")}`, {}, env, ctx);
      return { code: r.status, body: await r.json() };
    };
    const { settings } = await loadSettings(env.DB);
    const page = await buildPage(new URL("http://localhost/parts?cat=engines"), settings, "https://example.test", api);
    expect(page.title).toContain("Engines in Francistown");
    expect(page.canonical).toBe("https://example.test/parts?cat=engines");
    expect(page.body).toContain("<h1>Engines</h1>");
    // A filter on top of the category points back to the category page.
    const filtered = await buildPage(new URL("http://localhost/parts?cat=engines&pmax=5000"), settings, "https://example.test", api);
    expect(filtered.canonical).toBe("https://example.test/parts?cat=engines");

    const locs = (await sitemapEntries(env.DB, "https://example.test")).map((e) => e.loc);
    expect(locs).toContain("https://example.test/parts?cat=engines");
    expect(locs).not.toContain("https://example.test/parts?cat=spare-parts"); // no adverts yet
  });
});

describe("visitor counter", () => {
  const visit = (origin = "http://localhost") => publicApi.request("http://localhost/visit", { method: "POST", headers: { origin } }, env, ctx);

  it("adds up visits per Botswana day for the dashboard and reports, same-site only", async () => {
    expect((await visit("https://elsewhere.example")).status).toBe(403);
    expect((await visit()).status).toBe(204);
    expect((await visit()).status).toBe(204);
    const today = botswanaDay(Date.now());
    expect(sql().prepare("SELECT day, visitors FROM site_visits").all()).toEqual([{ day: today, visitors: 2 }]);

    // An earlier day this month counts towards the month, not today.
    const earlier = `${today.slice(0, 7)}-01`;
    if (earlier !== today) sql().prepare("INSERT INTO site_visits (day, visitors) VALUES (?, 5)").run(earlier);
    const home = (await (await call("/home", { as: "staff" })).json()) as { visitors: { today: number; month: number } };
    expect(home.visitors).toEqual({ today: 2, month: earlier !== today ? 7 : 2 });

    const reports = (await (await call("/reports?months=3", { as: "staff" })).json()) as { months: { month: string; visitors: number }[] };
    expect(reports.months.at(-1)).toMatchObject({ month: today.slice(0, 7), visitors: home.visitors.month });
    const csv = await (await call("/reports/csv?kind=visitors&months=1", { as: "staff" })).text();
    expect(csv).toBe(`Month,Visitors\r\n${today.slice(0, 7)},${home.visitors.month}\r\n`);
  });
});

describe("AI key from the dashboard", () => {
  /** Fakes the provider: /models lists these models for the good key and refuses others; chat replies "Hello". */
  function provider(goodKey: string, models = ["llama-3.1-8b-instant", "llama-3.3-70b-versatile"]) {
    const calls: { url: string; auth: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        const auth = new Headers(init.headers).get("authorization") ?? "";
        calls.push({ url, auth });
        if (auth !== `Bearer ${goodKey}`) return new Response("{}", { status: 401 });
        if (url.endsWith("/models")) return Response.json({ data: models.map((id) => ({ id })) });
        const chunk = { choices: [{ delta: { content: "Hello" } }] };
        return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
      }),
    );
    return calls;
  }
  const KEY = "gsk_test_1234567890abcdefWXYZ";

  it("encrypts and decrypts, and a value can't be read under another name or key", async () => {
    const sealed = await encryptSecret(env as unknown as Env, KEY);
    expect(sealed).not.toContain(KEY);
    expect(await decryptSecret(env as unknown as Env, sealed)).toBe(KEY);
    await expect(decryptSecret(env as unknown as Env, sealed, "other")).rejects.toThrow();
    const otherKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
    await expect(decryptSecret({ DATA_KEY: otherKey } as Env, sealed)).rejects.toThrow();
  });

  it("is checked with the provider, stored encrypted, never sent back, and only the Owner can set it", async () => {
    const calls = provider(KEY);
    expect((await call("/ai-key", { method: "PUT", body: { provider: "groq", key: KEY }, as: "staff" })).status).toBe(403);

    const bad = await call("/ai-key", { method: "PUT", body: { provider: "groq", key: "gsk_wrong_key_000000000000" } });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { message: string }).message).toMatch(/didn't accept this key/);
    const badModel = await call("/ai-key", { method: "PUT", body: { provider: "groq", key: KEY, model: "gpt-9" } });
    expect(((await badModel.json()) as { fields: Record<string, string> }).fields.model).toMatch(/can't use the model "gpt-9"/);
    expect(sql().prepare("SELECT count(*) AS n FROM app_secrets").get()).toEqual({ n: 0 });

    const before = (sql().prepare("SELECT value FROM app_meta WHERE key = 'settings_version'").get() as { value: number }).value;
    const ok = await call("/ai-key", { method: "PUT", body: { provider: "groq", key: ` ${KEY} ` } });
    expect(ok.status).toBe(200);
    const text = await ok.text();
    expect(text).not.toContain(KEY);
    expect(JSON.parse(text)).toMatchObject({ key: { provider: "groq", model: "llama-3.1-8b-instant", last4: "WXYZ", updated_by: "Neo" }, envKey: false, canStore: true });
    expect(calls.every((c) => c.url === "https://api.groq.com/openai/v1/models")).toBe(true);

    const row = sql().prepare("SELECT value, last4 FROM app_secrets").get() as { value: string; last4: string };
    expect(row.value).not.toContain(KEY);
    expect(row.last4).toBe("WXYZ");
    expect((sql().prepare("SELECT value FROM app_meta WHERE key = 'settings_version'").get() as { value: number }).value).toBe(before + 1);
    const audit = sql().prepare("SELECT summary FROM audit_log ORDER BY id DESC").get() as { summary: string };
    expect(audit.summary).toBe("AI chat: added the Groq key ending WXYZ (model llama-3.1-8b-instant)");
    expect(audit.summary).not.toContain(KEY.slice(0, 10));

    // The settings screen and the public site learn that a key is there.
    const settings = (await (await call("/settings")).json()) as { chat: { ready: boolean; key: { last4: string } } };
    expect(settings.chat).toMatchObject({ ready: true, key: { last4: "WXYZ" } });
    expect(JSON.stringify(settings)).not.toContain(KEY);
    expect((await loadSettings(env.DB)).aiKeySaved).toBe(true);
  });

  it("is used by the chat ahead of the Worker secret, with the model the Owner picks", async () => {
    env.AI_API_KEY = "env-secret-key-00000000";
    const calls = provider(KEY);
    await call("/ai-key", { method: "PUT", body: { provider: "groq", key: KEY } });
    expect((await call("/ai-key", { method: "PATCH", body: { model: "llama-3.3-70b-versatile" } })).status).toBe(200);
    expect(await aiConfig(env as unknown as Env, env.DB)).toEqual({ baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", key: KEY });

    sql().prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('chat', ?, 0)").run(JSON.stringify({ ...SETTINGS_DEFAULTS.chat, enabled: true }));
    sql().exec("UPDATE app_meta SET value = value + 1 WHERE key = 'settings_version'");
    forgetSettings();
    const res = await chatApi.request(
      "http://localhost/",
      { method: "POST", headers: { origin: "http://localhost", "content-type": "application/json", "cf-connecting-ip": "1.2.3.4" }, body: JSON.stringify({ messages: [{ role: "user", content: "Hi" }] }) },
      env,
      ctx,
    );
    expect(await res.text()).toContain("Hello");
    const chatCall = calls.at(-1)!;
    expect(chatCall).toEqual({ url: "https://api.groq.com/openai/v1/chat/completions", auth: `Bearer ${KEY}` });

    // Removing it falls back to the Worker secret.
    const removed = (await (await call("/ai-key", { method: "DELETE" })).json()) as { key: null; envKey: boolean };
    expect(removed).toMatchObject({ key: null, envKey: true });
    expect(await aiConfig(env as unknown as Env, env.DB)).toEqual({ baseUrl: "https://env-ai.test/v1", model: "env-model", key: "env-secret-key-00000000" });
  });

  it("can't be saved without DATA_KEY, and the chat stays off without any key", async () => {
    provider(KEY);
    env.DATA_KEY = "";
    const r = await call("/ai-key", { method: "PUT", body: { provider: "openai", key: KEY } });
    expect(r.status).toBe(503);
    expect(await aiConfig(env as unknown as Env, env.DB)).toBeNull();
    const bad = await call("/ai-key", { method: "PUT", body: { provider: "openai", key: "has spaces in the key 12345" } });
    expect(bad.status).toBe(503);
  });
});
