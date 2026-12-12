import { useEffect, useState } from "react";

export type FetchState<T> =
  | { status: "loading" }
  | { status: "ok"; data: T }
  | { status: "error"; code: number; data?: unknown };

type Settled = { ok: boolean; code: number; body: unknown };

// Responses fetched ahead of time (card hover/touch) or recently, kept briefly
// so opening a detail page or going back is instant.
const cache = new Map<string, { at: number; p: Promise<Settled>; done?: Settled }>();
const TTL = 60_000;

// The Worker inlines the first page's API responses into the HTML
// (<script id="initial-data">, keyed by API URL), so the page renders from
// them at once instead of making its first requests after the script loads.
function seed() {
  try {
    const el = typeof document !== "undefined" ? document.getElementById("initial-data") : null;
    if (!el?.textContent) return;
    const data = JSON.parse(el.textContent) as Record<string, { code: number; body: unknown }>;
    for (const [url, r] of Object.entries(data)) {
      const s: Settled = { ok: r.code >= 200 && r.code < 300, code: r.code, body: r.body };
      cache.set(url, { at: Date.now(), p: Promise.resolve(s), done: s });
    }
  } catch {
    // Bad or missing data: the page fetches as usual.
  }
}
seed();

function load(url: string): Promise<Settled> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.p;
  const p = fetch(url, { headers: { accept: "application/json" } }).then(
    async (r) => ({ ok: r.ok, code: r.status, body: await r.json().catch(() => undefined) }),
    () => ({ ok: false, code: 0, body: undefined }),
  );
  const entry: { at: number; p: Promise<Settled>; done?: Settled } = { at: Date.now(), p };
  cache.set(url, entry);
  p.then((s) => (entry.done = s));
  // Don't keep failures: the next visit tries again.
  p.then((s) => !s.ok && s.code !== 404 && s.code !== 410 && cache.delete(url));
  if (cache.size > 80) cache.delete(cache.keys().next().value!);
  return p;
}

/** Starts loading a URL so a later useApi() for it resolves at once. */
export function prefetch(url: string) {
  void load(url);
}

function toState<T>(s: Settled): FetchState<T> {
  return s.ok ? { status: "ok", data: s.body as T } : { status: "error", code: s.code, data: s.body };
}

function settled(url: string | null): Settled | undefined {
  const hit = url ? cache.get(url) : undefined;
  return hit && Date.now() - hit.at < TTL ? hit.done : undefined;
}

export function useApi<T>(url: string | null): FetchState<T> {
  const [state, setState] = useState<FetchState<T>>(() => {
    const done = settled(url);
    return done ? toState<T>(done) : { status: "loading" };
  });
  useEffect(() => {
    if (!url) return;
    let alive = true;
    const done = settled(url);
    setState(done ? toState<T>(done) : { status: "loading" });
    load(url).then((s) => alive && setState(toState<T>(s)));
    return () => {
      alive = false;
    };
  }, [url]);
  return state;
}

/** One-off GET for code that manages its own state (e.g. "Load more"). */
export async function getJson<T>(url: string): Promise<T> {
  const s = await load(url);
  if (!s.ok) throw Object.assign(new Error(`HTTP ${s.code}`), { code: s.code, body: s.body });
  return s.body as T;
}
