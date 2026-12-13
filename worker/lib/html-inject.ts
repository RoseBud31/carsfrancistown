// Puts the Owner's settings into every public HTML page on its way out
// (brief 7.1): the theme as CSS variables in a <style> at the end of <head>,
// preloads for the chosen font, the icons, and the public settings as inline
// JSON for the app to read before its first render. Nothing is fetched by the
// browser first, so there's no flash of the old look.
//
// Every value here was validated when it was saved (hex colours, a font from a
// fixed list, site/ image keys), and the JSON is escaped for a <script> block
// anyway.
import { FONTS, themeCss, type SiteSettings } from "../../src/shared/settings-defaults";
import { publicSettings, type LoadedSettings } from "./site-settings";
import type { PageModel } from "./seo-page";

const attr = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** JSON that can sit inside <script> without ending it or breaking old parsers. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const img = (key: string) => `/img/${key}`;

/** Icon links: the Owner's uploaded icons, or the built-in ones. */
export function iconLinks(s: SiteSettings): string {
  const t = s.theme;
  if (!t.icon32) {
    return [
      `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`,
      `<link rel="icon" href="/brand/icon-32.png" type="image/png" sizes="32x32">`,
      `<link rel="apple-touch-icon" href="/brand/icon-180.png">`,
    ].join("");
  }
  return [
    `<link rel="icon" href="${attr(img(t.icon32))}" type="image/png" sizes="32x32">`,
    t.icon180 ? `<link rel="apple-touch-icon" href="${attr(img(t.icon180))}">` : "",
  ].join("");
}

export function headHtml(loaded: LoadedSettings, chatReady = false): string {
  const s = loaded.settings;
  const font = FONTS[s.theme.font] ?? FONTS["radio-canada"];
  return [
    // The crawlable copy in #root is hidden here, before the body is read, not
    // only in the stylesheet: the dev server adds the stylesheet with script,
    // so the copy would show for a frame on every refresh.
    `<style id="site-theme">${themeCss(s.theme).replace(/</g, "")}@media (scripting:enabled){#root>.ssr{display:none}}</style>`,
    ...font.files.slice(0, 2).map((f) => `<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`),
    iconLinks(s),
    `<link rel="manifest" href="/manifest.webmanifest">`,
    s.seo.gscVerification ? `<meta name="google-site-verification" content="${attr(s.seo.gscVerification)}">` : "",
    `<script id="site-settings" type="application/json">${scriptJson(publicSettings(loaded, chatReady))}</script>`,
  ].join("");
}

/** Per-page head tags: canonical, robots, Open Graph, JSON-LD and the main image preload. */
export function pageHead(page: PageModel, siteName: string, pageUrl: string): string {
  const og = (p: string, v: string | number) => `<meta property="${p}" content="${attr(String(v))}">`;
  const img = page.image;
  return [
    page.canonical ? `<link rel="canonical" href="${attr(page.canonical)}">` : "",
    page.noindex ? `<meta name="robots" content="noindex">` : "",
    og("og:site_name", siteName),
    og("og:type", page.ogType),
    og("og:title", page.title),
    og("og:description", page.description),
    og("og:url", page.canonical ?? pageUrl),
    og("og:locale", "en_BW"),
    img ? og("og:image", img.url) : "",
    img?.width ? og("og:image:width", img.width) : "",
    img?.height ? og("og:image:height", img.height) : "",
    `<meta name="twitter:card" content="${img && img.width !== 512 ? "summary_large_image" : "summary"}">`,
    ...page.jsonLd.map((ld) => `<script type="application/ld+json">${scriptJson(ld)}</script>`),
    ...page.preload.map(
      (pre) =>
        `<link rel="preload" as="image" href="${attr(pre.href)}"${pre.srcset ? ` imagesrcset="${attr(pre.srcset)}"` : ""}${pre.sizes ? ` imagesizes="${attr(pre.sizes)}"` : ""} fetchpriority="high">`,
    ),
  ].join("");
}

/** Cloudflare Web Analytics (cookie-free), when the Owner has set a token. The token was checked as 32 hex characters. */
export function analyticsTag(token: string): string {
  if (!/^[a-f0-9]{32}$/.test(token)) return "";
  return `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="${attr(JSON.stringify({ token }))}"></script>`;
}

/**
 * A public page: the settings (theme, icons, settings JSON), then the page's
 * own title, meta, JSON-LD, inlined API data and the crawlable copy in #root.
 */
export function injectPage(
  res: Response,
  loaded: LoadedSettings,
  page: PageModel,
  opts: { pageUrl: string; chatReady?: boolean },
): Response {
  const s = loaded.settings;
  const head =
    headHtml(loaded, opts.chatReady) +
    pageHead(page, s.seo.siteName, opts.pageUrl) +
    `<script id="initial-data" type="application/json">${scriptJson(page.data)}</script>` +
    analyticsTag(s.seo.analyticsToken);
  const out = new HTMLRewriter()
    // index.html carries defaults so the raw file works on its own; these replace them.
    .on('link[rel="preload"][as="font"], link[rel="icon"], link[rel="apple-touch-icon"]', { element: (e) => void e.remove() })
    .on('meta[name="theme-color"]', { element: (e) => void e.setAttribute("content", s.theme.background) })
    .on("title", { element: (e) => void e.setInnerContent(page.title) })
    .on('meta[name="description"]', { element: (e) => void e.setAttribute("content", page.description) })
    .on("head", { element: (e) => void e.append(head, { html: true }) })
    .on("#root", { element: (e) => void e.setInnerContent(`<div class="ssr">${page.body}</div>`, { html: true }) })
    // Hold the first paint until the app has rendered (see src/main.tsx).
    .on('script[type="module"][src]', { element: (e) => void e.setAttribute("blocking", "render") })
    .transform(res);
  const headers = new Headers(out.headers);
  // Always check for a fresh copy: a change shows on the next page load.
  headers.set("cache-control", "no-cache");
  headers.delete("etag");
  headers.delete("content-length");
  if (page.noindex) headers.set("x-robots-tag", "noindex");
  return new Response(out.body, { status: page.status, headers });
}

/** The dashboard keeps its own look; it only takes the Owner's icons. */
export function injectAdminIcons(res: Response, s: SiteSettings): Response {
  return new HTMLRewriter()
    .on('link[rel="icon"], link[rel="apple-touch-icon"]', { element: (e) => void e.remove() })
    .on("head", { element: (e) => void e.append(iconLinks(s), { html: true }) })
    .transform(res);
}

/** Web app manifest (Add to home screen), from the settings. */
export function manifest(s: SiteSettings) {
  const t = s.theme;
  const icons = t.icon192 && t.icon512
    ? [
        { src: img(t.icon192), sizes: "192x192", type: "image/png" },
        { src: img(t.icon512), sizes: "512x512", type: "image/png" },
      ]
    : [
        { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      ];
  return {
    name: s.seo.siteName,
    short_name: s.seo.siteName.length > 12 ? s.seo.siteName.split(/\s+/)[0] : s.seo.siteName,
    start_url: "/",
    display: "browser",
    background_color: t.background,
    theme_color: t.background,
    icons,
  };
}
