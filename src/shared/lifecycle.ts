// Advert lifecycle maths (brief 5), shared by the Worker and the dashboard so
// the date shown before "Renew" is the date the server will set.
import { DAY_MS } from "./constants";

export interface LifecycleSettings {
  advertDays: number;
  graceDays: number;
  expiringSoonDays: number;
}

export type ShownStatus = "active" | "expired" | "deleted";

/** Status as people see it: an active advert past its expiry is expired, even before the nightly job runs. */
export function shownStatus(status: string, expiresAt: number, now: number): ShownStatus {
  if (status === "active" && expiresAt <= now) return "expired";
  return status as ShownStatus;
}

/**
 * New expiry after renewing. A live advert gets the days added to its current
 * expiry (renewing early never loses days); an expired one counts from now.
 */
export function renewedExpiry(status: string, expiresAt: number, now: number, advertDays: number): number {
  return shownStatus(status, expiresAt, now) === "active" ? expiresAt + advertDays * DAY_MS : now + advertDays * DAY_MS;
}

/** When an expired advert will be deleted for good. Before the nightly job has set purge_at, it's expiry + grace. */
export function purgeTime(purgeAt: number | null, expiresAt: number, graceDays: number): number {
  return purgeAt ?? expiresAt + graceDays * DAY_MS;
}

/** Whole days left, rounded up: "3 days left" until the last moment. */
export function daysLeft(at: number, now: number): number {
  return Math.max(0, Math.ceil((at - now) / DAY_MS));
}
