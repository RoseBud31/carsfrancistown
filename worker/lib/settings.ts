// System settings (brief 7.5): advert duration, grace period, expiring-soon
// window, max photos and whether staff may add brands. Stored with the other
// settings sections; see site-settings.ts.
import { SETTINGS_DEFAULTS, type SystemSettings } from "../../src/shared/settings-defaults";
import { systemSchema } from "../../src/shared/settings-schema";
import { mergeText } from "../../src/shared/site-defaults";

export type { SystemSettings };
export const SYSTEM_DEFAULTS: SystemSettings = SETTINGS_DEFAULTS.system;

export async function getSystemSettings(db: D1Database): Promise<SystemSettings> {
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'system'").first<{ value: string }>();
  if (!row) return SYSTEM_DEFAULTS;
  try {
    const r = systemSchema.safeParse(mergeText(SYSTEM_DEFAULTS, JSON.parse(row.value)));
    return r.success ? r.data : SYSTEM_DEFAULTS;
  } catch {
    // A bad document falls back to the defaults.
    return SYSTEM_DEFAULTS;
  }
}
