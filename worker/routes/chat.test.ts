// AI chat (brief 12, Phase 8 "done when"): answers come only from real live
// adverts, and every limit triggers. The AI provider is faked: it asks for a
// search first, then replies, like a real model with tool calling.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatApi } from "./chat";
import { fakeD1 } from "../test/fake-env";
import { forgetSettings, publicSettings } from "../lib/site-settings";
import { SETTINGS_DEFAULTS } from "../../src/shared/settings-defaults";
import type { ChatEvent } from "../../src/shared/chat";

const DAY = 86_400_000;
let env: Record<string, unknown> & { DB: ReturnType<typeof fakeD1> };
const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;

function setChat(chat: Partial<typeof SETTINGS_DEFAULTS.chat>) {
  env.DB.sqlite
    .prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('chat', ?, 0)")
    .run(JSON.stringify({ ...SETTINGS_DEFAULTS.chat, ...chat }));
  env.DB.sqlite.exec("UPDATE app_meta SET value = value + 1 WHERE key = 'settings_version'");
  forgetSettings();
}

function advert(stock: string, o: { title: string; brand: string; body: string; price: number; status?: string; expires?: number }) {
  env.DB.sqlite
    .prepare(
      `INSERT INTO listings (stock_number, type, dealer_id, title, brand_id, body_type_id, price, status, published_at, last_listed_at, expires_at, created_at, updated_at)
       VALUES (?, 'vehicle_sale', 1, ?, (SELECT id FROM brands WHERE slug = ?), (SELECT id FROM body_types WHERE slug = ?), ?, ?, 0, 0, ?, 0, 0)`,
    )
    .run(stock, o.title, o.brand, o.body, o.price, o.status ?? "active", o.expires ?? Date.now() + 30 * DAY);
}

beforeEach(() => {
  env = { DB: fakeD1(), AI_BASE_URL: "https://ai.test/v1", AI_MODEL: "test-model", AI_API_KEY: "test-key" };
  env.DB.sqlite.exec(`INSERT INTO dealers (id, slug, name, type, phone_1, created_at, updated_at) VALUES (1, 'kgosi', 'Kgosi Motors', 'car_dealer', '+26771234567', 0, 0)`);
  advert("CF-00001", { title: "Toyota Hilux 2.4 GD-6", brand: "toyota", body: "bakkie-single-cab", price: 135000 });
  advert("CF-00002", { title: "Toyota Hilux 2.8 Raider", brand: "toyota", body: "bakkie-double-cab", price: 385000 });
  advert("CF-00003", { title: "Toyota Corolla 1.6", brand: "toyota", body: "sedan", price: 99000 });
  advert("CF-00004", { title: "Nissan NP200", brand: "nissan", body: "bakkie-single-cab", price: 88000 });
  advert("CF-00005", { title: "Toyota Hilux 2.0 VVTi", brand: "toyota", body: "bakkie-single-cab", price: 120000, status: "expired" });
  setChat({ enabled: true, faq: [{ q: "How do I advertise?", a: "WhatsApp the owner." }], instructions: "Mention Saturdays." });
});

afterEach(() => vi.unstubAllGlobals());

/** A streamed provider response made of OpenAI-style chunks. */
function sse(chunks: unknown[]) {
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}
const toolCall = (name: string, args: unknown) =>
  sse([
    { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name, arguments: "" } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args) } }] } }] },
  ]);
const reply = (text: string) => sse(text.match(/.{1,12}/gs)!.map((t) => ({ choices: [{ delta: { content: t } }] })));

/** Fakes the provider with the given responses in order; returns the request bodies it got. */
function provider(...responses: Response[]) {
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return responses.shift() ?? new Response("no more", { status: 500 });
    }),
  );
  return bodies;
}

function ask(messages: { role: string; content: string }[], headers: Record<string, string> = {}) {
  return chatApi.request(
    "http://localhost/",
    { method: "POST", headers: { origin: "http://localhost", "content-type": "application/json", "cf-connecting-ip": "1.2.3.4", ...headers }, body: JSON.stringify({ messages }) },
    env,
    ctx,
  );
}
const one = (content: string) => [{ role: "user", content }];

async function events(res: Response): Promise<ChatEvent[]> {
  return (await res.text())
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => JSON.parse(l.slice(5)) as ChatEvent);
}
const textOf = (evs: ChatEvent[]) => evs.map((e) => (e.type === "text" ? e.text : "")).join("");

describe("chat answers from real adverts", () => {
  it('"Any Toyota bakkies under P150,000?" finds only the live, matching advert and links only real ones', async () => {
    const bodies = provider(
      toolCall("search_listings", { type: "vehicle_sale", brand: "Toyota", body: "bakkies", max_price: 150000, model: null }),
      reply("Yes, one: CF-00001 Toyota Hilux 2.4 GD-6 for P 135,000 at Kgosi Motors. Also CF-09999 (made up)."),
    );
    const res = await ask(one("Any Toyota bakkies under P150,000?"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const evs = await events(res);

    // The search the model asked for reached D1 and came back with only CF-00001.
    const toolMsg = (bodies[1].messages as { role: string; content: string }[]).find((m) => m.role === "tool")!;
    const result = JSON.parse(toolMsg.content);
    expect(result.total).toBe(1);
    expect(result.adverts.map((a: { stock_number: string }) => a.stock_number)).toEqual(["CF-00001"]);
    expect(result.adverts[0].price).toBe("P 135,000");

    // Streamed text, then links for real adverts only (not the invented CF-09999).
    expect(textOf(evs)).toContain("CF-00001");
    const cards = evs.find((e) => e.type === "cards");
    expect(cards).toEqual({ type: "cards", items: [expect.objectContaining({ stock_number: "CF-00001", url: "/vehicles/CF-00001", price: "P 135,000", dealer: "Kgosi Motors" })] });
    expect(evs.at(-1)).toEqual({ type: "done" });

    // Cost controls on the provider call; the last round can't call tools again.
    expect(bodies[0]).toMatchObject({ model: "test-model", max_tokens: 400, stream: true });
    expect((bodies[0].tools as unknown[]).length).toBe(2);
    expect((bodies[0].messages as { content: string }[])[0].content).toContain("How do I advertise?");
    expect((bodies[0].messages as { content: string }[])[0].content).toContain("Mention Saturdays.");
  });

  it("looks up a dealer with get_dealer", async () => {
    const bodies = provider(toolCall("get_dealer", { name: "kgosi" }), reply("Kgosi Motors has 4 live adverts."));
    await events(await ask(one("Tell me about Kgosi")));
    const tool = JSON.parse((bodies[1].messages as { role: string; content: string }[]).find((m) => m.role === "tool")!.content);
    expect(tool.dealers[0]).toMatchObject({ name: "Kgosi Motors", live_adverts: 4, page: "/dealers/kgosi" });
    expect(tool.dealers[0].phones[0].number).toBe("+26771234567");
  });

  it("refuses bad tool arguments without touching the database query text", async () => {
    const bodies = provider(toolCall("search_listings", { type: "spaceships'; DROP TABLE listings;--" }), reply("Sorry, I couldn't search that."));
    await events(await ask(one("hi")));
    expect(JSON.parse((bodies[1].messages as { role: string; content: string }[]).find((m) => m.role === "tool")!.content)).toHaveProperty("error");
    expect(env.DB.sqlite.prepare("SELECT count(*) AS n FROM listings").get()).toEqual({ n: 5 });
  });

  it("says the chat is busy when the provider fails", async () => {
    provider(new Response("upstream down", { status: 502 }));
    const evs = await events(await ask(one("hello")));
    expect(evs).toContainEqual(expect.objectContaining({ type: "error", code: "busy" }));
  });
});

describe("chat limits", () => {
  it("is off unless the Owner turns it on, and needs the AI key", async () => {
    setChat({ enabled: false });
    expect(await (await ask(one("hi"))).json()).toMatchObject({ type: "error", code: "off" });
    setChat({ enabled: true });
    env.AI_API_KEY = "";
    expect((await ask(one("hi"))).status).toBe(503);
  });

  it("only answers this site's pages", async () => {
    expect((await ask(one("hi"), { origin: "https://elsewhere.example" })).status).toBe(403);
  });

  it("caps message length and conversation turns", async () => {
    expect((await ask(one("x".repeat(501)))).status).toBe(413);
    const long = Array.from({ length: 13 }, (_, i) => [{ role: "user", content: `q${i}` }, { role: "assistant", content: `a${i}` }]).flat().slice(0, -1);
    const res = await ask(long);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "too_long" });
  });

  it("stops a visitor after 20 messages in 10 minutes", async () => {
    env.DB.sqlite.prepare("INSERT INTO rate_limits (key, window_start, count) VALUES ('chat:1.2.3.4', ?, 20)").run(Date.now() - 60_000);
    const res = await ask(one("hi"));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "rate_limited" });
    // A new window starts once the old one is over.
    env.DB.sqlite.prepare("UPDATE rate_limits SET window_start = ?").run(Date.now() - 11 * 60_000);
    provider(reply("Hello!"));
    expect((await ask(one("hi"))).status).toBe(200);
  });

  it("says busy once the Owner's daily cap is reached", async () => {
    setChat({ enabled: true, dailyCap: 1 });
    provider(reply("Hello!"));
    expect((await ask(one("hi"))).status).toBe(200);
    const res = await ask(one("again"), { "cf-connecting-ip": "5.6.7.8" });
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "busy" });
  });
});

describe("chat on public pages", () => {
  it("shows only when switched on and the AI key is set", () => {
    const loaded = { settings: { ...SETTINGS_DEFAULTS, chat: { ...SETTINGS_DEFAULTS.chat, enabled: true } }, version: 1 };
    expect(publicSettings(loaded, true).chat.enabled).toBe(true);
    expect(publicSettings(loaded, false).chat.enabled).toBe(false);
    // The FAQ and instructions stay on the server.
    expect(JSON.stringify(publicSettings(loaded, true))).not.toContain("instructions");
  });
});
