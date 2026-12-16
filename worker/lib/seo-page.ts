// What the Worker puts into each public page's HTML (brief 10): the status
// code, <title>, description, canonical URL, Open Graph tags, JSON-LD, a plain
// HTML copy of the main content for crawlers that don't run scripts, and the
// page's API responses so the app renders without a second request.
//
// Data comes from the public API itself (through `api`), so the inlined JSON
// is exactly what the app would have fetched. All text is escaped here; the
// JSON is escaped when it is written into the page (html-inject.ts).
import {
  CONDITIONS, DEALER_TYPES, DEALER_TYPE_LABELS, DRIVES, DRIVING_SIDES, FUELS, LISTING_TYPE_PATH, TRANSMISSIONS, optionLabel,
  type DealerType, type ListingType,
} from "../../src/shared/constants";
import { formatDate, formatEngine, formatMileage, formatPrice, formatPricePerDay } from "../../src/shared/format";
import { readFilters, type Facets } from "../../src/shared/search";
import { HOME_API, contentPageApi, dealerApi, dealersApi, facetsApi, listPages, listingApi, searchApi } from "../../src/shared/page-data";
import * as seo from "../../src/shared/seo";
import { photoSrcSet } from "../../src/shared/img";
import { HOME_SECTIONS, plural, type SiteText } from "../../src/shared/site-defaults";
import type { SiteSettings } from "../../src/shared/settings-defaults";
import type {
  ContentPage, DealerGone, DealerPageData, DealerSummary, HeroSlides, ListingCardData, ListingDetail, ListingGone, SearchResult,
  SectionCounts,
} from "../../src/shared/types";

export type ApiResult = { code: number; body: unknown };
/** Fetches a public API URL (/api/public/...) the way the browser would. */
export type ApiFetch = (path: string) => Promise<ApiResult>;

export interface PageModel {
  status: number;
  redirect?: string;
  title: string;
  description: string;
  /** Absolute canonical URL; null on pages that aren't indexed. */
  canonical: string | null;
  noindex: boolean;
  image: { url: string; width?: number; height?: number } | null;
  ogType: "website" | "product";
  jsonLd: object[];
  /** Crawlable HTML for the page's main content (already escaped). */
  body: string;
  /** API responses for the app, keyed by API URL. */
  data: Record<string, ApiResult>;
  /** The page's first images, preloaded with the same src/srcset the app uses. */
  preload: { href: string; srcset?: string; sizes?: string }[];
}

export const esc = (s: string | number) =>
  String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

const PATH_TYPE = Object.fromEntries(Object.entries(LISTING_TYPE_PATH).map(([t, p]) => [p, t])) as Record<string, ListingType>;
const STOCK_SEGMENT = /^(CF-\d{5,6})(?:-[a-z0-9-]*)?$/i;
const SLUG = /^[a-z0-9-]{1,80}$/;

const BUSINESS_TYPE: Record<DealerType, string> = {
  car_dealer: "AutoDealer",
  rental_company: "AutoRental",
  service_provider: "AutoRepair",
  parts_seller: "AutoPartsStore",
};
const ITEM_CONDITION: Record<string, string> = {
  new: "https://schema.org/NewCondition",
  used: "https://schema.org/UsedCondition",
  damaged: "https://schema.org/DamagedCondition",
};


function clip(s: string, max = 160): string {
  const flat = s.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max * 0.6 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

/** Plain text from the Owner's Markdown: no markup, links reduced to their words. */
function markdownText(md: string): string[] {
  return md
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .replace(/^#{1,3}\s+/gm, "")
        .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, "")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/(\*\*|__|\*|_)(.+?)\1/g, "$2")
        .trim(),
    )
    .filter(Boolean);
}

const iso = (ms: number) => new Date(ms).toISOString();

export async function buildPage(url: URL, s: SiteSettings, siteUrl: string, api: ApiFetch): Promise<PageModel> {
  const t: SiteText = s.text;
  const path = url.pathname;
  const abs = (p: string) => `${siteUrl}${p}`;
  const imgAbs = (key: string) => abs(`/img/${key}`);
  const data: Record<string, ApiResult> = {};
  const get = async <T>(apiUrl: string): Promise<{ code: number; body: T }> => {
    const r = await api(apiUrl);
    data[apiUrl] = r;
    return r as { code: number; body: T };
  };
  const defaultImage = s.seo.ogImage
    ? { url: imgAbs(s.seo.ogImage) }
    : { url: s.theme.icon512 ? imgAbs(s.theme.icon512) : abs("/brand/icon-512.png"), width: 512, height: 512 };

  const page = (p: Partial<PageModel> & { title: string }): PageModel => ({
    status: 200,
    description: s.seo.description,
    canonical: abs(path),
    noindex: false,
    image: defaultImage,
    ogType: "website",
    jsonLd: [],
    body: "",
    data,
    preload: [],
    ...p,
    title: seo.fullTitle(s.seo, p.title),
  });
  const redirect = (to: string): PageModel => ({ ...page({ title: "" }), status: 301, redirect: to });

  const crumbs = (items: [string, string][]) => ({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [[s.seo.siteName, "/"] as [string, string], ...items].map(([name, p], i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: abs(p),
    })),
  });

  const priceOf = (it: Pick<ListingCardData, "type" | "price" | "price_per_day">) => {
    if (it.type === "rental") return it.price_per_day != null ? formatPricePerDay(it.price_per_day) : t.labels.priceOnRequest;
    if (it.price != null) return formatPrice(it.price);
    return it.type === "service" ? "" : t.labels.priceOnRequest;
  };
  const href = (it: Pick<ListingCardData, "type" | "stock_number">) => `/${LISTING_TYPE_PATH[it.type]}/${it.stock_number}`;
  const cardList = (items: ListingCardData[]) =>
    items.length
      ? `<ul>${items
          .map((it) => {
            const price = priceOf(it);
            return `<li><a href="${esc(href(it))}">${esc(it.title)}</a>${price ? `, ${esc(price)}` : ""}, ${esc(it.dealer_name)}</li>`;
          })
          .join("")}</ul>`
      : `<p>${esc(t.labels.emptyList)}</p>`;

  const notFound = () =>
    page({
      status: 404,
      title: t.notFound.heading,
      canonical: null,
      noindex: true,
      body: `<h1>${esc(t.notFound.heading)}</h1><p>${esc(t.notFound.body)}</p><p><a href="/">${esc(t.notFound.button)}</a></p>`,
    });

  // Trailing slashes: one URL per page.
  if (path.length > 1 && path.endsWith("/")) return redirect(path.replace(/\/+$/, "") + url.search);

  const parts = path.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });

  // ---- Home
  if (parts.length === 0) {
    const shown = new Set(t.home.layout.filter((l) => l.show && (HOME_SECTIONS as readonly string[]).includes(l.id)).map((l) => l.id));
    type Items = { items: ListingCardData[] };
    const [counts, slides, vehicles, rentals, services, dealers] = await Promise.all([
      get<SectionCounts>(HOME_API.counts),
      get<HeroSlides>(HOME_API.featured),
      shown.has("vehicles") ? get<Items>(HOME_API.vehicles) : null,
      shown.has("rentals") ? get<Items>(HOME_API.rentals) : null,
      shown.has("services") ? get<Items>(HOME_API.services) : null,
      shown.has("dealers") ? get<{ items: DealerSummary[] }>(HOME_API.dealers) : null,
    ]);
    const section = (title: string, link: string, to: string, r: { code: number; body: Items } | null) =>
      r && r.code === 200 ? `<h2>${esc(title)}</h2>${cardList(r.body.items)}<p><a href="${to}">${esc(link)}</a></p>` : "";
    const sec = t.home.sections;
    const quick = (Object.keys(t.home.quickLinks) as ListingType[])
      .map((type) => {
        const n = counts.code === 200 ? ` (${counts.body[type] ?? 0})` : "";
        return `<li><a href="/${LISTING_TYPE_PATH[type]}">${esc(t.home.quickLinks[type].label)}</a>${n}</li>`;
      })
      .join("");

    // The slideshow's first photo, or the Owner's hero photo when nothing is featured.
    let preload: PageModel["preload"] = [];
    const heroPhotoShown = t.home.heroImage && (slides.code !== 200 || !slides.body.featured);
    const first = slides.code === 200 ? slides.body.items[0]?.photo : null;
    if (heroPhotoShown) preload = [{ href: `/img/${t.home.heroImage}` }];
    else if (first) preload = [{ href: `/img/${first.full}`, srcset: photoSrcSet(first), sizes: "(min-width: 1024px) 40vw, 100vw" }];

    const sameAs = Object.values(s.social).filter(Boolean);
    return page({
      title: seo.homeTitle(t),
      preload,
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "Organization",
          name: s.seo.siteName,
          url: abs("/"),
          logo: s.theme.logo ? imgAbs(s.theme.logo) : defaultImage.url,
          ...(s.contact.phone ? { telephone: s.contact.phone } : {}),
          ...(s.contact.email ? { email: s.contact.email } : {}),
          ...(sameAs.length ? { sameAs } : {}),
        },
        {
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: s.seo.siteName,
          url: abs("/"),
          potentialAction: {
            "@type": "SearchAction",
            target: { "@type": "EntryPoint", urlTemplate: `${abs("/vehicles")}?q={search_term_string}` },
            "query-input": "required name=search_term_string",
          },
        },
      ],
      body:
        `<h1>${esc(t.home.heroHeading)}</h1><p>${esc(t.home.heroSub)}</p><ul>${quick}</ul>` +
        section(sec.vehicles.title, sec.vehicles.link, "/vehicles", vehicles) +
        section(sec.rentals.title, sec.rentals.link, "/rentals", rentals) +
        section(sec.services.title, sec.services.link, "/services", services) +
        (dealers && dealers.code === 200
          ? `<h2>${esc(sec.dealers.title)}</h2><ul>${dealers.body.items
              .map((d) => `<li><a href="/dealers/${esc(d.slug)}">${esc(d.name)}</a>, ${esc(DEALER_TYPE_LABELS[d.type])}</li>`)
              .join("")}</ul>`
          : "") +
        (shown.has("advertise")
          ? `<h2>${esc(t.home.advertise.heading)}</h2><p>${esc(t.home.advertise.body)}</p><p><a href="${esc(t.home.advertise.href)}">${esc(t.home.advertise.button)}</a></p>`
          : ""),
    });
  }

  const [first, second, ...rest] = parts;

  // ---- Advert lists: /vehicles, /rentals, /services, /parts
  if (PATH_TYPE[first] && !second) {
    const type = PATH_TYPE[first];
    const filters = readFilters(url.searchParams, type);
    const current = filters.page ?? 1;
    const [fx, ...results] = await Promise.all([
      get<Facets>(facetsApi(type)),
      ...listPages(current).map((p) => get<SearchResult>(searchApi(type, filters, p))),
    ]);
    const ok = results.every((r) => r.code === 200);
    const items = ok ? results.flatMap((r) => r.body.items) : [];
    const total = ok ? results[results.length - 1].body.total : 0;
    // A category on its own (/parts?cat=engines) is a page of its own: its
    // own heading, title and canonical address. Other filters point to it.
    const category = filters.cat && fx.code === 200 ? fx.body.categories.find((o) => o.value === filters.cat)?.label : undefined;
    const filtered = Object.keys(filters).some((k) => k !== "page" && !(k === "cat" && category));
    const heading = category ?? t.lists[type].heading;
    const listPath = `/${first}${category ? `?cat=${encodeURIComponent(filters.cat!)}` : ""}`;
    const pageLink = (n: number) => `${listPath}${category ? "&" : "?"}page=${n}`;
    const next = ok && (current - 1) * 24 + results[results.length - 1].body.items.length < total;
    return page({
      title: seo.listTitle(t, type, category),
      description: seo.listDescription(t, type, category),
      // Filtered lists point to the plain list (or the category page); pages of those are their own pages.
      canonical: abs(!filtered && current > 1 ? pageLink(current) : listPath),
      // The first two cards' photos (the app loads them eagerly on the first page).
      preload: current === 1 ? items.slice(0, 2).flatMap((it) => (it.thumb ? [{ href: `/img/${it.thumb}` }] : [])) : [],
      jsonLd: [crumbs(category ? [[t.lists[type].heading, `/${first}`], [category, listPath]] : [[heading, `/${first}`]])],
      body:
        `<h1>${esc(heading)}</h1><p>${esc(plural(t.labels.resultCount, total))}</p>${cardList(items)}` +
        (next && !filtered ? `<p><a href="${esc(pageLink(current + 1))}" rel="next">${esc(t.labels.loadMore)}</a></p>` : ""),
    });
  }

  // ---- Advert detail: /vehicles/CF-00123 (also /vehicles/CF-00123-toyota-hilux)
  if (PATH_TYPE[first] && second && rest.length === 0) {
    const m = STOCK_SEGMENT.exec(second);
    if (!m) return notFound();
    const stock = m[1].toUpperCase();
    const r = await api(listingApi(stock));
    if (r.code !== 200 && r.code !== 410) {
      // The app asks for the stock number as typed in the URL.
      data[listingApi(second)] = r;
      return notFound();
    }
    data[listingApi(stock)] = r;
    const typed = r.body as { type: ListingType };
    const canonicalPath = `/${LISTING_TYPE_PATH[typed.type]}/${stock}`;
    if (path !== canonicalPath) return redirect(canonicalPath);

    if (r.code === 410) {
      const gone = r.body as ListingGone;
      return page({
        status: 410,
        title: `${t.gone.heading}: ${gone.title}`,
        description: `${gone.title}. ${t.gone.body}`,
        canonical: null,
        noindex: true,
        body:
          `<h1>${esc(t.gone.heading)}</h1><p>${esc(gone.title)}</p><p>${esc(t.gone.body)}</p>` +
          `<p><a href="/dealers/${esc(gone.dealer.slug)}">${esc(gone.dealer.name)}</a></p>` +
          (gone.similar.length ? `<h2>${esc(t.gone.similarHeading)}</h2>${cardList(gone.similar)}` : ""),
      });
    }

    const it = r.body as ListingDetail;
    const pageUrl = abs(canonicalPath);
    const dealerUrl = abs(`/dealers/${it.dealer.slug}`);
    const cover = it.photos[0];
    const price = priceOf(it);
    const listHeading = t.lists[it.type].heading;

    const details: [string, string][] = (
      [
        ["Make", it.brand ?? ""],
        ["Model", it.model ?? ""],
        ["Year", it.year ? String(it.year) : ""],
        ["Mileage", it.mileage_km != null ? formatMileage(it.mileage_km) : ""],
        ["Transmission", optionLabel(TRANSMISSIONS, it.transmission)],
        ["Fuel", optionLabel(FUELS, it.fuel)],
        ["Body type", it.body_type ?? ""],
        ["Engine", it.engine_cc ? formatEngine(it.engine_cc) : ""],
        ["Drive", optionLabel(DRIVES, it.drive)],
        ["Driving side", optionLabel(DRIVING_SIDES, it.driving_side)],
        ["Colour", it.colour ?? ""],
        ["Condition", optionLabel(CONDITIONS, it.condition)],
        ["Category", it.service_category ?? ""],
        ["Area served", it.area_served ?? ""],
        [t.labels.stock, it.stock_number],
      ] as [string, string][]
    ).filter(([, v]) => v);

    const seller = { "@type": BUSINESS_TYPE[it.dealer.type], name: it.dealer.name, url: dealerUrl };
    const amount = it.type === "rental" ? it.price_per_day : it.price;
    const offer: Record<string, unknown> = {
      "@type": "Offer",
      url: pageUrl,
      priceCurrency: "BWP",
      availability: "https://schema.org/InStock",
      validFrom: iso(it.renewed_at ?? it.published_at),
      seller,
      ...(amount != null ? { price: amount } : {}),
      ...(it.condition && ITEM_CONDITION[it.condition] ? { itemCondition: ITEM_CONDITION[it.condition] } : {}),
    };
    if (it.type === "rental" && amount != null) {
      offer.businessFunction = "http://purl.org/goodrelations/v1#LeaseOut";
      offer.priceSpecification = { "@type": "UnitPriceSpecification", price: amount, priceCurrency: "BWP", unitCode: "DAY" };
    }
    const images = it.photos.map((p) => imgAbs(p.full));
    const common = {
      "@context": "https://schema.org",
      name: it.title,
      url: pageUrl,
      ...(images.length ? { image: images } : {}),
      ...(it.description ? { description: clip(it.description, 500) } : {}),
    };
    let item: Record<string, unknown>;
    if (it.type === "service") {
      item = {
        ...common,
        "@type": "Service",
        ...(it.service_category ? { serviceType: it.service_category } : {}),
        areaServed: it.area_served || "Francistown, Botswana",
        provider: seller,
        ...(amount != null ? { offers: offer } : {}),
      };
    } else if (it.type === "parts_offer") {
      item = { ...common, "@type": "Product", sku: it.stock_number, ...(it.service_category ? { category: it.service_category } : {}), ...(it.brand ? { brand: { "@type": "Brand", name: it.brand } } : {}), offers: offer };
    } else {
      item = {
        ...common,
        "@type": "Car",
        sku: it.stock_number,
        ...(it.brand ? { brand: { "@type": "Brand", name: it.brand } } : {}),
        ...(it.model ? { model: it.model } : {}),
        ...(it.year ? { vehicleModelDate: String(it.year) } : {}),
        ...(it.body_type ? { bodyType: it.body_type } : {}),
        ...(it.fuel ? { fuelType: optionLabel(FUELS, it.fuel) } : {}),
        ...(it.transmission ? { vehicleTransmission: optionLabel(TRANSMISSIONS, it.transmission) } : {}),
        ...(it.drive ? { driveWheelConfiguration: optionLabel(DRIVES, it.drive) } : {}),
        ...(it.engine_cc
          ? { vehicleEngine: { "@type": "EngineSpecification", engineDisplacement: { "@type": "QuantitativeValue", value: it.engine_cc, unitCode: "CMQ" } } }
          : {}),
        ...(it.mileage_km != null ? { mileageFromOdometer: { "@type": "QuantitativeValue", value: it.mileage_km, unitCode: "KMT" } } : {}),
        ...(it.colour ? { color: it.colour } : {}),
        offers: offer,
      };
    }

    const description = it.description
      ? `<h2>${esc(it.type === "vehicle_sale" ? t.labels.description : t.labels.details)}</h2><p>${esc(it.description).replace(/\n/g, "<br>")}</p>`
      : "";
    const features = it.features.length
      ? `<h2>${esc(t.labels.features)}</h2><ul>${it.features.flatMap((g) => g.features).map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`
      : "";
    const phones = it.contacts.map((n) => `<li><a href="tel:${esc(n.phone)}">${esc(n.phone)}</a></li>`).join("");

    return page({
      title: seo.advertTitle(t, it),
      description: clip(seo.advertDescription(t, it)),
      ogType: "product",
      image: cover ? { url: imgAbs(cover.full), width: cover.width, height: cover.height } : defaultImage,
      preload: cover
        ? [{ href: `/img/${cover.full}`, srcset: photoSrcSet(cover), sizes: "(min-width: 1024px) 760px, 100vw" }]
        : [],
      jsonLd: [item, crumbs([[listHeading, `/${first}`], [it.title, canonicalPath]])],
      body:
        `<h1>${esc(it.title)}</h1>` +
        (it.variant ? `<p>${esc(it.variant)}</p>` : "") +
        (price ? `<p><strong>${esc(price)}</strong></p>` : "") +
        `<p><a href="/dealers/${esc(it.dealer.slug)}">${esc(it.dealer.name)}</a>${it.dealer.location ? `, ${esc(it.dealer.location)}` : ""}</p>` +
        `<p>${esc(formatDate(it.renewed_at ?? it.published_at))}</p>` +
        `<h2>${esc(t.labels.keyDetails)}</h2><dl>${details.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` +
        description +
        features +
        (phones ? `<h2>${esc(t.labels.contactDealer)}</h2><ul>${phones}</ul>` : "") +
        `<p><a href="/dealers/${esc(it.dealer.slug)}">${esc(t.labels.moreFromDealer)}</a></p>` +
        `<p><a href="/${first}">${esc(listHeading)}</a></p>`,
    });
  }

  // ---- Dealers
  if (first === "dealers" && !second) {
    const raw = url.searchParams.get("type");
    const type = (DEALER_TYPES as readonly string[]).includes(raw ?? "") ? (raw as DealerType) : null;
    const r = await get<{ items: DealerSummary[] }>(dealersApi(type));
    const items = r.code === 200 ? r.body.items : [];
    return page({
      title: seo.dealersTitle(t),
      canonical: abs(type ? `/dealers?type=${type}` : "/dealers"),
      jsonLd: [crumbs([[t.dealers.heading, "/dealers"]])],
      body:
        `<h1>${esc(t.dealers.heading)}</h1>` +
        (items.length
          ? `<ul>${items
              .map(
                (d) =>
                  `<li><a href="/dealers/${esc(d.slug)}">${esc(d.name)}</a>, ${esc(DEALER_TYPE_LABELS[d.type])}${d.location ? `, ${esc(d.location)}` : ""}, ${esc(plural(t.labels.activeAdverts, d.active_count))}</li>`,
              )
              .join("")}</ul>`
          : `<p>${esc(t.dealers.empty)}</p>`),
    });
  }

  if (first === "dealers" && second && rest.length === 0) {
    if (second !== second.toLowerCase() && SLUG.test(second.toLowerCase())) return redirect(`/dealers/${second.toLowerCase()}`);
    if (!SLUG.test(second)) return notFound();
    const r = await get<DealerPageData | DealerGone>(dealerApi(second));
    if (r.code === 410) {
      return page({
        status: 410,
        title: t.dealers.goneHeading,
        canonical: null,
        noindex: true,
        body: `<h1>${esc(t.dealers.goneHeading)}</h1><p>${esc(t.dealers.goneBody)}</p><p><a href="/dealers">${esc(t.dealers.heading)}</a></p>`,
      });
    }
    if (r.code !== 200) return notFound();
    const { dealer: d, items } = r.body as DealerPageData;
    const dealerPath = `/dealers/${d.slug}`;
    const phones = d.contacts.map((n) => `<li><a href="tel:${esc(n.phone)}">${esc(n.phone)}</a></li>`).join("");
    const street = d.address || d.location;
    return page({
      title: seo.dealerTitle(t, d.name),
      description: d.about ? clip(d.about) : seo.dealerDescription(t, d.name, d.type),
      image: d.logo_key ? { url: imgAbs(d.logo_key) } : defaultImage,
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": BUSINESS_TYPE[d.type],
          name: d.name,
          url: abs(dealerPath),
          ...(d.contacts[0] ? { telephone: d.contacts[0].phone } : {}),
          ...(d.logo_key ? { logo: imgAbs(d.logo_key), image: imgAbs(d.logo_key) } : {}),
          ...(d.about ? { description: clip(d.about, 500) } : {}),
          address: {
            "@type": "PostalAddress",
            ...(street ? { streetAddress: street } : {}),
            addressLocality: "Francistown",
            addressCountry: "BW",
          },
        },
        crumbs([[t.dealers.heading, "/dealers"], [d.name, dealerPath]]),
      ],
      body:
        `<h1>${esc(d.name)}</h1><p>${esc(DEALER_TYPE_LABELS[d.type])}${d.location ? `, ${esc(d.location)}` : ""}</p>` +
        (d.address ? `<p>${esc(d.address)}</p>` : "") +
        (d.about ? `<p>${esc(d.about).replace(/\n/g, "<br>")}</p>` : "") +
        (phones ? `<ul>${phones}</ul>` : "") +
        `<h2>${esc(t.dealers.advertsHeading)}</h2>` +
        (items.length ? cardList(items) : `<p>${esc(t.dealers.noAdverts)}</p>`),
    });
  }

  // ---- Content pages
  if (first === "p" && second && rest.length === 0) {
    if (!SLUG.test(second)) return notFound();
    const r = await get<ContentPage>(contentPageApi(second));
    if (r.code !== 200) return notFound();
    const p = r.body;
    const paras = markdownText(p.body);
    return page({
      title: p.meta_title || p.title,
      description: p.meta_description || (paras.length ? clip(paras.join(" ")) : s.seo.description),
      jsonLd: [crumbs([[p.title, `/p/${p.slug}`]])],
      body: `<h1>${esc(p.title)}</h1>${paras.map((x) => `<p>${esc(x)}</p>`).join("")}`,
    });
  }

  // ---- Contact
  if (first === "contact" && !second) {
    const c = s.contact;
    const lines = [
      c.businessName ? `<p>${esc(c.businessName)}</p>` : "",
      c.phone ? `<p>${esc(t.contact.phone)}: <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></p>` : "",
      c.email ? `<p>${esc(t.contact.email)}: <a href="mailto:${esc(c.email)}">${esc(c.email)}</a></p>` : "",
      c.address ? `<p>${esc(t.contact.address)}: ${esc(c.address)}</p>` : "",
      c.hours ? `<p>${esc(t.contact.hours)}: ${esc(c.hours)}</p>` : "",
    ].join("");
    return page({
      title: t.contact.heading,
      description: clip(t.contact.body),
      jsonLd: [crumbs([[t.contact.heading, "/contact"]])],
      body: `<h1>${esc(t.contact.heading)}</h1><p>${esc(t.contact.body)}</p>${lines}`,
    });
  }

  // ---- Saved adverts: only in this browser, so not for search engines
  if (first === "saved" && !second) {
    return page({
      title: t.saved.heading,
      canonical: null,
      noindex: true,
      body: `<h1>${esc(t.saved.heading)}</h1><p>${esc(t.saved.intro)}</p>`,
    });
  }

  return notFound();
}
