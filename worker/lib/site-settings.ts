// Loading and saving site settings (brief 7). One settings row per section.
// Site text is stored as only what differs from the defaults, so improved
// defaults reach the site without overwriting the Owner's own wording.
import { SECTION_SCHEMAS } from "../../src/shared/settings-schema";
import {
  SETTINGS_DEFAULTS, SETTINGS_SECTIONS, type PublicSettings, type SettingsSection, type SiteSettings,
} from "../../src/shared/settings-defaults";
import { diffText, mergeText, siteDefaults } from "../../src/shared/site-defaults";

export interface LoadedSettings {
  settings: SiteSettings;
  version: number;
  /** An AI chat key is saved in the dashboard (saving or removing it bumps the version). */
  aiKeySaved?: boolean;
}

/** Every section: saved values over the defaults, re-checked; a damaged row falls back to the defaults. */
export async function loadSettings(db: D1Database): Promise<LoadedSettings> {
  const [rows, meta, aiKey] = await db.batch([
    db.prepare(`SELECT key, value FROM settings WHERE key IN (${SETTINGS_SECTIONS.map(() => "?").join(", ")})`).bind(...SETTINGS_SECTIONS),
    db.prepare("SELECT value FROM app_meta WHERE key = 'settings_version'"),
    db.prepare("SELECT 1 FROM app_secrets WHERE name = 'ai_key'"),
  ]);
  const saved = new Map((rows.results as { key: string; value: string }[]).map((r) => [r.key, r.value]));
  const out = {} as Record<SettingsSection, unknown>;
  for (const section of SETTINGS_SECTIONS) {
    out[section] = parseSection(section, saved.get(section));
  }
  return {
    settings: out as unknown as SiteSettings,
    version: (meta.results[0] as { value: number } | undefined)?.value ?? 1,
    aiKeySaved: aiKey.results.length > 0,
  };
}

// Settings for a known version, kept in this Worker instance between requests.
// Every settings save bumps the version, so a stale copy is never used; it is
// also dropped after a minute in case the database was changed by hand.
let memo: { at: number; loaded: LoadedSettings } | null = null;

export async function settingsFor(db: D1Database, version: number): Promise<LoadedSettings> {
  if (memo && memo.loaded.version === version && Date.now() - memo.at < 60_000) return memo.loaded;
  const loaded = await loadSettings(db);
  memo = { at: Date.now(), loaded };
  return loaded;
}

/** For tests: forget the kept settings. */
export function forgetSettings() {
  memo = null;
}

function parseSection(section: SettingsSection, json: string | undefined): unknown {
  const defaults = SETTINGS_DEFAULTS[section];
  if (!json) return defaults;
  try {
    const merged = mergeText(defaults, JSON.parse(json));
    const r = SECTION_SCHEMAS[section].safeParse(merged);
    return r.success ? r.data : defaults;
  } catch {
    return defaults;
  }
}

/** The JSON to store for a section's validated value. */
export function storedValue(section: SettingsSection, value: unknown): string {
  return JSON.stringify(section === "text" ? (diffText(siteDefaults, value) ?? {}) : value);
}

/** What public pages get: no chat instructions, FAQ or system values. */
/** chatReady: the AI key is set, so the chat can show when the Owner turns it on. */
export function publicSettings({ settings: s, version }: LoadedSettings, chatReady = false): PublicSettings {
  return {
    version,
    theme: s.theme,
    text: diffText(siteDefaults, s.text) ?? {},
    contact: s.contact,
    social: s.social,
    announcement: s.announcement,
    seo: { siteName: s.seo.siteName, titleTemplate: s.seo.titleTemplate },
    chat: { enabled: chatReady && s.chat.enabled, assistantName: s.chat.assistantName, welcome: s.chat.welcome },
  };
}

/** Every uploaded site image the settings point at. */
export function referencedAssets(s: SiteSettings): Set<string> {
  const t = s.theme;
  return new Set([t.logo, t.logoMobile, t.icon32, t.icon180, t.icon192, t.icon512, s.text.home.heroImage, s.seo.ogImage].filter(Boolean));
}

/** Human names for changed fields, for the audit log ("primary, font"). */
export function changedFields(before: unknown, after: unknown, prefix = ""): string[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  if (before && after && typeof before === "object" && typeof after === "object" && !Array.isArray(before) && !Array.isArray(after)) {
    return Object.keys({ ...before, ...after }).flatMap((k) =>
      changedFields((before as Record<string, unknown>)[k], (after as Record<string, unknown>)[k], prefix ? `${prefix}.${k}` : k),
    );
  }
  return [prefix || "value"];
}
