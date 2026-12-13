// Site settings (brief 7): types and defaults for every section. No Zod here,
// because the public site imports this; the Worker and dashboard validate
// with settings-schema.ts.
import { LIFECYCLE_DEFAULTS } from "./constants";
import { siteDefaults, type SiteText } from "./site-defaults";

/** Self-hosted fonts the Owner can choose from (Latin subsets, font-display: swap). */
export const FONTS = {
  "radio-canada": {
    label: "Radio Canada",
    display: '"Radio Canada Big", ui-sans-serif, system-ui, sans-serif',
    body: '"Radio Canada", ui-sans-serif, system-ui, sans-serif',
    files: ["/fonts/radio-canada-big.woff2", "/fonts/radio-canada.woff2"],
  },
  inter: {
    label: "Inter",
    display: '"Inter", ui-sans-serif, system-ui, sans-serif',
    body: '"Inter", ui-sans-serif, system-ui, sans-serif',
    files: ["/fonts/inter.woff2"],
  },
  montserrat: {
    label: "Montserrat",
    display: '"Montserrat", ui-sans-serif, system-ui, sans-serif',
    body: '"Montserrat", ui-sans-serif, system-ui, sans-serif',
    files: ["/fonts/montserrat.woff2"],
  },
  poppins: {
    label: "Poppins",
    display: '"Poppins", ui-sans-serif, system-ui, sans-serif',
    body: '"Poppins", ui-sans-serif, system-ui, sans-serif',
    files: ["/fonts/poppins-700.woff2", "/fonts/poppins-400.woff2", "/fonts/poppins-500.woff2"],
  },
} as const;
export type FontId = keyof typeof FONTS;

export interface ThemeSettings {
  /** Brand colour for buttons and the hero field (default the brand yellow). */
  primary: string;
  /** Text on the brand colour. */
  primaryText: string;
  background: string;
  /** Panels and image placeholders, one step off the background. */
  surface: string;
  text: string;
  muted: string;
  /** The dark band (services section, photo counters). */
  accent: string;
  font: FontId;
  corners: "sharp" | "rounded";
  /** R2 keys under site/, or "" for none. */
  logo: string;
  logoMobile: string;
  /** PNG icons generated in the browser from the uploaded favicon. */
  icon32: string;
  icon180: string;
  icon192: string;
  icon512: string;
}

export interface ContactSettings {
  businessName: string;
  phone: string;
  phone2: string;
  whatsapp: string;
  email: string;
  address: string;
  mapUrl: string;
  hours: string;
}

export const SOCIAL_NETWORKS = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
  youtube: "YouTube",
  linkedin: "LinkedIn",
} as const;
export type SocialSettings = Record<keyof typeof SOCIAL_NETWORKS, string>;

export interface AnnouncementSettings {
  show: boolean;
  text: string;
  link: string;
  tone: "primary" | "dark";
}

export interface SeoSettings {
  siteName: string;
  /** "{page} | Cars Francistown" */
  titleTemplate: string;
  description: string;
  ogImage: string;
  gscVerification: string;
  analyticsToken: string;
}

export interface ChatSettings {
  enabled: boolean;
  assistantName: string;
  welcome: string;
  faq: { q: string; a: string }[];
  instructions: string;
  dailyCap: number;
}

export interface SystemSettings {
  advertDays: number;
  graceDays: number;
  expiringSoonDays: number;
  maxPhotos: number;
  /** Staff may add brands and models from the advert form (brief 4.2). */
  staffCanAddBrands: boolean;
}

export interface SiteSettings {
  theme: ThemeSettings;
  text: SiteText;
  contact: ContactSettings;
  social: SocialSettings;
  announcement: AnnouncementSettings;
  seo: SeoSettings;
  chat: ChatSettings;
  system: SystemSettings;
}
export type SettingsSection = keyof SiteSettings;
export const SETTINGS_SECTIONS = ["theme", "text", "contact", "social", "announcement", "seo", "chat", "system"] as const satisfies readonly SettingsSection[];

export const THEME_DEFAULTS: ThemeSettings = {
  primary: "#ffcc00",
  primaryText: "#0f141e",
  background: "#f8f7f3",
  surface: "#edece7",
  text: "#0f141e",
  muted: "#575b64",
  accent: "#0f141e",
  font: "radio-canada",
  corners: "sharp",
  logo: "",
  logoMobile: "",
  icon32: "",
  icon180: "",
  icon192: "",
  icon512: "",
};

export const SETTINGS_DEFAULTS: SiteSettings = {
  theme: THEME_DEFAULTS,
  text: siteDefaults,
  contact: { businessName: "Cars Francistown", phone: "", phone2: "", whatsapp: "", email: "", address: "Francistown, Botswana", mapUrl: "", hours: "" },
  social: { facebook: "", instagram: "", tiktok: "", x: "", youtube: "", linkedin: "" },
  announcement: { show: false, text: "", link: "", tone: "primary" },
  seo: {
    siteName: "Cars Francistown",
    titleTemplate: "{page} | Cars Francistown",
    description:
      "Find cars for sale, car rentals, mechanics, towing, tyres and parts in Francistown, Botswana. Contact dealers directly by phone or WhatsApp.",
    ogImage: "",
    gscVerification: "",
    analyticsToken: "",
  },
  chat: {
    enabled: false,
    assistantName: "Cars Francistown assistant",
    welcome: "Hi! Ask me about cars, rentals, mechanics or parts in Francistown.",
    faq: [],
    instructions: "",
    dailyCap: 300,
  },
  system: { ...LIFECYCLE_DEFAULTS, staffCanAddBrands: true },
};

/** What the public pages receive (inlined into the HTML by the Worker). */
export interface PublicSettings {
  version: number;
  theme: ThemeSettings;
  /** Only the text the Owner changed; the page lays it over the defaults. */
  text: unknown;
  contact: ContactSettings;
  social: SocialSettings;
  announcement: AnnouncementSettings;
  seo: Pick<SeoSettings, "siteName" | "titleTemplate">;
  chat: Pick<ChatSettings, "enabled" | "assistantName" | "welcome">;
}

/** Theme colours that must be hex (#rrggbb). */
export const THEME_COLOURS = ["primary", "primaryText", "background", "surface", "text", "muted", "accent"] as const;

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The pairs people read, with the minimum WCAG AA ratio for body text. */
export const CONTRAST_PAIRS = [
  { fg: "primaryText", bg: "primary", label: "Text on the brand colour" },
  { fg: "text", bg: "background", label: "Text on the background" },
  { fg: "muted", bg: "background", label: "Muted text on the background" },
  { fg: "text", bg: "surface", label: "Text on panels" },
  { fg: "background", bg: "accent", label: "Text on the dark band" },
] as const satisfies readonly { fg: (typeof THEME_COLOURS)[number]; bg: (typeof THEME_COLOURS)[number]; label: string }[];

/**
 * CSS variables for a theme. The base tokens take the Owner's colours; the
 * in-between shades are mixed from them, so any palette stays coherent.
 */
export function themeVars(t: ThemeSettings): Record<string, string> {
  const f = FONTS[t.font] ?? FONTS["radio-canada"];
  const rounded = t.corners === "rounded";
  return {
    "--color-accent": t.primary,
    "--color-field": t.primary,
    "--color-mark": t.primary,
    "--color-accent-strong": `color-mix(in oklch, ${t.primary}, black 8%)`,
    "--color-accent-ink": t.primaryText,
    "--color-field-ink": t.primaryText,
    "--color-mark-ink": t.primaryText,
    "--color-paper": t.background,
    "--color-paper-2": t.surface,
    "--color-paper-3": `color-mix(in oklch, ${t.surface}, ${t.text} 6%)`,
    "--color-rule": `color-mix(in oklch, ${t.background}, ${t.text} 13%)`,
    "--color-ink": t.text,
    "--color-ink-2": `color-mix(in oklch, ${t.text}, ${t.background} 14%)`,
    "--color-focus": t.text,
    "--color-muted": t.muted,
    "--color-night": t.accent,
    "--color-night-2": `color-mix(in oklch, ${t.accent}, ${t.background} 8%)`,
    "--color-night-ink": t.background,
    "--color-night-muted": `color-mix(in oklch, ${t.background} 72%, ${t.accent})`,
    "--font-display": f.display,
    "--font-body": f.body,
    "--radius-control": rounded ? "10px" : "0px",
    "--radius-card": rounded ? "14px" : "0px",
  };
}

/**
 * The theme as a style rule. The doubled :root outranks the stylesheet's own
 * :root tokens whatever order the two arrive in.
 */
export function themeCss(t: ThemeSettings, selector = ":root:root"): string {
  return `${selector}{${Object.entries(themeVars(t))
    .map(([k, v]) => `${k}:${v}`)
    .join(";")}}`;
}
