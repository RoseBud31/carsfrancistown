// Small lists of stock numbers kept in localStorage: the saved list (wishlist)
// and recently viewed adverts. Storage can be full, blocked or private, so
// every access is wrapped and the lists simply stay empty when it fails.
import { useSyncExternalStore } from "react";

export interface StockList {
  use(): readonly string[];
  get(): readonly string[];
  has(stock: string): boolean;
  add(stock: string): void;
  remove(stock: string): void;
  toggle(stock: string): boolean;
  clear(): void;
}

const STOCK = /^CF-\d{5,6}$/;
const EMPTY: readonly string[] = [];

function createStockList(key: string, max: number): StockList {
  let cache: readonly string[] | null = null;
  const listeners = new Set<() => void>();

  const read = (): readonly string[] => {
    if (cache) return cache;
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? "[]");
      cache = Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && STOCK.test(s)).slice(0, max) : EMPTY;
    } catch {
      cache = EMPTY;
    }
    return cache;
  };

  const write = (next: readonly string[]) => {
    cache = next.slice(0, max);
    try {
      localStorage.setItem(key, JSON.stringify(cache));
    } catch {
      // Keep the in-memory copy for this visit.
    }
    listeners.forEach((l) => l());
  };

  const subscribe = (l: () => void) => {
    listeners.add(l);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) {
        cache = null;
        l();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  };

  const list: StockList = {
    use: () => useSyncExternalStore(subscribe, read, () => EMPTY),
    get: read,
    has: (s) => read().includes(s),
    add: (s) => write([s, ...read().filter((x) => x !== s)]),
    remove: (s) => write(read().filter((x) => x !== s)),
    toggle: (s) => {
      const on = !read().includes(s);
      if (on) list.add(s);
      else list.remove(s);
      return on;
    },
    clear: () => write(EMPTY),
  };
  return list;
}

/** Adverts the visitor saved with the heart button. */
export const saved = createStockList("cf:saved", 100);
/** The last adverts the visitor opened, newest first. */
export const recent = createStockList("cf:recent", 12);
