// Validation for every settings section (Worker and dashboard; never in the
// public bundle). The site text schema is built from the defaults, so every
// default string is editable and nothing else can be stored.
import { z } from "zod";
import { normalizePhone } from "./phone";
import { HOME_SECTIONS, siteDefaults } from "./site-defaults";
import { FONTS, SOCIAL_NETWORKS, type FontId, type SettingsSection } from "./settings-defaults";

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a colour like #ffcc00").transform((v) => v.toLowerCase());

/** An uploaded site image (R2 key under site/), or "" for none. */
export const siteAsset = z.union([z.literal(""), z.string().regex(/^site\/[a-z0-9-]+\.(png|jpg|webp|svg)$/, "Upload the image again")]);

/** A site path ("/p/about"), a web address (https://…), or mailto:/tel:. */
const link = z
  .string()
  .trim()
  .max(300)
  .refine((v) => /^\/(?!\/)/.test(v) || /^https:\/\/[^\s]+$/.test(v) || /^(mailto|tel):[^\s]+$/.test(v), "Use a site path like /p/about, or a web address starting https://");
const optionalLink = z.union([z.literal(""), link]);
const httpsUrl = z.union([z.literal(""), z.string().trim().max(300).regex(/^https:\/\/[^\s]+$/, "Use a web address starting https://")]);
const phone = z
  .string()
  .trim()
  .max(40)
  .transform((v, ctx) => {
    if (!v) return "";
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Use a Botswana number like 71 234 567, or +267…" });
      return z.NEVER;
    }
    return n;
  });

// ---------------------------------------------------------------------------
// Site text, from the defaults

const navItem = z.object({ to: link, label: z.string().trim().min(1, "Give it a label").max(40), show: z.boolean() });
const footerLink = z.object({ to: link, label: z.string().trim().min(1, "Give it a label").max(40) });
const layoutItem = z.object({ id: z.enum(HOME_SECTIONS), show: z.boolean() });

/** Special rules for some paths in the text; everything else follows its default's type. */
const TEXT_RULES: Record<string, z.ZodType> = {
  nav: z.array(navItem).min(1).max(10),
  "footer.links": z.array(footerLink).max(12),
  "home.layout": z
    .array(layoutItem)
    .length(HOME_SECTIONS.length)
    .refine((l) => new Set(l.map((x) => x.id)).size === HOME_SECTIONS.length, "Each home section once"),
  "home.heroImage": siteAsset,
  "home.advertise.href": link,
  "brand.wordmark": z.array(z.string().trim().min(1).max(30)).length(2),
  whatsappTemplate: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .refine((v) => v.includes("{title}") && v.includes("{stock}"), "Keep {title} and {stock} in the message"),
};

function textSchema(def: unknown, path: string): z.ZodType {
  if (TEXT_RULES[path]) return TEXT_RULES[path];
  if (typeof def === "string") {
    const s = z.string().trim().min(1, "This can't be empty").max(def.length > 80 ? 800 : 200);
    // Counted text ({ one, other }): the "other" form needs the number.
    return path.endsWith(".other") ? s.refine((v) => v.includes("{n}"), "Keep {n} where the number goes") : s;
  }
  if (typeof def === "boolean") return z.boolean();
  if (def && typeof def === "object" && !Array.isArray(def)) {
    return z.object(Object.fromEntries(Object.entries(def).map(([k, v]) => [k, textSchema(v, path ? `${path}.${k}` : k)])));
  }
  throw new Error(`No text rule for ${path}`);
}

export const textSettingsSchema = textSchema(siteDefaults, "");

// ---------------------------------------------------------------------------
// The other sections

export const themeSchema = z.object({
  primary: hex,
  primaryText: hex,
  background: hex,
  surface: hex,
  text: hex,
  muted: hex,
  accent: hex,
  font: z.enum(Object.keys(FONTS) as [FontId, ...FontId[]]),
  corners: z.enum(["sharp", "rounded"]),
  logo: siteAsset,
  logoMobile: siteAsset,
  icon32: siteAsset,
  icon180: siteAsset,
  icon192: siteAsset,
  icon512: siteAsset,
});

export const contactSchema = z.object({
  businessName: z.string().trim().max(80),
  phone,
  phone2: phone,
  whatsapp: phone,
  email: z.union([z.literal(""), z.email("Check the email address").max(120)]),
  address: z.string().trim().max(300),
  mapUrl: httpsUrl,
  hours: z.string().trim().max(300),
});

export const socialSchema = z.object(
  Object.fromEntries(Object.keys(SOCIAL_NETWORKS).map((k) => [k, httpsUrl])) as Record<keyof typeof SOCIAL_NETWORKS, typeof httpsUrl>,
);

export const announcementSchema = z
  .object({
    show: z.boolean(),
    text: z.string().trim().max(160),
    link: optionalLink,
    tone: z.enum(["primary", "dark"]),
  })
  .refine((a) => !a.show || a.text.length > 0, { message: "Write the announcement, or turn it off", path: ["text"] });

export const seoSchema = z.object({
  siteName: z.string().trim().min(1).max(60),
  titleTemplate: z
    .string()
    .trim()
    .max(80)
    .refine((v) => v.includes("{page}"), "Keep {page} where the page name goes"),
  description: z.string().trim().min(1).max(300),
  ogImage: siteAsset,
  gscVerification: z.union([z.literal(""), z.string().trim().regex(/^[A-Za-z0-9_-]{10,100}$/, "Paste only the content value of the meta tag")]),
  analyticsToken: z.union([z.literal(""), z.string().trim().regex(/^[a-f0-9]{32}$/, "Paste the 32-character token")]),
});

export const chatSchema = z.object({
  enabled: z.boolean(),
  assistantName: z.string().trim().min(1).max(60),
  welcome: z.string().trim().min(1).max(300),
  faq: z
    .array(z.object({ q: z.string().trim().min(1, "Write the question").max(200), a: z.string().trim().min(1, "Write the answer").max(1500) }))
    .max(60),
  instructions: z.string().trim().max(3000),
  dailyCap: z.number().int().min(0).max(20000),
});

export const systemSchema = z
  .object({
    advertDays: z.number().int().min(1).max(365),
    graceDays: z.number().int().min(1).max(90),
    expiringSoonDays: z.number().int().min(0).max(60),
    maxPhotos: z.number().int().min(1).max(30),
    staffCanAddBrands: z.boolean(),
  })
  .refine((s) => s.expiringSoonDays < s.advertDays, { message: "Must be shorter than the advert duration", path: ["expiringSoonDays"] });

export const SECTION_SCHEMAS: Record<SettingsSection, z.ZodType> = {
  theme: themeSchema,
  text: textSettingsSchema,
  contact: contactSchema,
  social: socialSchema,
  announcement: announcementSchema,
  seo: seoSchema,
  chat: chatSchema,
  system: systemSchema,
};

export const SECTION_LABELS: Record<SettingsSection, string> = {
  theme: "Theme and branding",
  text: "Site text",
  contact: "Contact details",
  social: "Social links",
  announcement: "Announcement bar",
  seo: "SEO",
  chat: "AI chat",
  system: "System",
};
