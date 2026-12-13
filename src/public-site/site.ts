// The site's settings as the public pages see them. The Worker inlines them
// into the HTML (<script id="site-settings" type="application/json">), so they
// are there before the first render: no request, no flash. Without them (e.g.
// the Vite dev server's own HTML) the defaults apply.
import { SETTINGS_DEFAULTS, type PublicSettings } from "../shared/settings-defaults";
import { mergeText, siteDefaults, whatsappMessage, type SiteText } from "../shared/site-defaults";

function read(): Partial<PublicSettings> {
  try {
    const el = typeof document !== "undefined" ? document.getElementById("site-settings") : null;
    return el?.textContent ? (JSON.parse(el.textContent) as Partial<PublicSettings>) : {};
  } catch {
    return {};
  }
}

const injected = read();
const d = SETTINGS_DEFAULTS;

export const settings = {
  version: injected.version ?? 0,
  theme: mergeText(d.theme, injected.theme),
  contact: mergeText(d.contact, injected.contact),
  social: mergeText(d.social, injected.social),
  announcement: mergeText(d.announcement, injected.announcement),
  seo: mergeText({ siteName: d.seo.siteName, titleTemplate: d.seo.titleTemplate }, injected.seo),
  chat: mergeText({ enabled: false, assistantName: d.chat.assistantName, welcome: d.chat.welcome }, injected.chat),
};

/** All site text: defaults with the Owner's changes. */
export const site: SiteText = mergeText(siteDefaults, injected.text);

/** The WhatsApp message for an advert, from the Owner's template. */
export function advertMessage(title: string, stock: string) {
  return whatsappMessage(title, stock, site.whatsappTemplate);
}
