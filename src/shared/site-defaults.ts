// Default site text. Components never hard-code copy: they read the site text
// object, which is these defaults with the Owner's changes from settings laid
// over them (mergeText). Every string here is editable in the dashboard.
// Counts use { one, other } with {n} for the number (see plural()).

const raw = {
  brand: {
    name: "Cars Francistown",
    // The wordmark is the name in two lines until the new logo arrives.
    wordmark: ["Cars", "Francistown"],
  },
  nav: [
    { to: "/vehicles", label: "Cars for sale", show: true },
    { to: "/rentals", label: "Rentals", show: true },
    { to: "/services", label: "Services", show: true },
    { to: "/parts", label: "Engines & parts", show: true },
    { to: "/dealers", label: "Dealers", show: true },
  ],
  home: {
    heroHeading: "Find your next car in Francistown",
    heroSub: "Cars, rentals, mechanics, engines and parts from local businesses.",
    searchPlaceholder: "e.g. Hilux or CF-00123",
    searchLabel: "Search by make, model or stock number",
    searchButton: "Search",
    /** Optional photo (R2 key) shown in the hero when no adverts are featured. */
    heroImage: "",
    /** Home page sections, in order. */
    layout: [
      { id: "vehicles", show: true },
      { id: "recent", show: true },
      { id: "rentals", show: true },
      { id: "services", show: true },
      { id: "dealers", show: true },
      { id: "advertise", show: true },
    ],
    sections: {
      vehicles: { title: "Latest cars", link: "See all cars" },
      rentals: { title: "Cars to rent", link: "See all rentals" },
      services: { title: "Mechanics, towing and more", link: "See all services" },
      dealers: { title: "Local dealers", link: "See all dealers" },
    },
    quickLinks: {
      vehicle_sale: { label: "Cars for sale", hint: "Cars, bakkies, SUVs" },
      rental: { label: "Rentals", hint: "Hire by the day" },
      service: { label: "Services", hint: "Mechanics, towing, tyres" },
      parts_offer: { label: "Engines & parts", hint: "Engines, spares and batteries" },
    },
    advertise: {
      heading: "Sell or fix cars in Francistown?",
      body: "We post and manage your adverts for you. Buyers call or WhatsApp you directly.",
      button: "Advertise with us",
      href: "/p/advertise",
    },
  },
  labels: {
    call: "Call",
    whatsapp: "WhatsApp",
    share: "Share",
    linkCopied: "Link copied",
    loadMore: "Load more",
    stock: "Stock",
    keyDetails: "Key details",
    features: "Features",
    description: "About this car",
    details: "Details",
    seeSimilar: "See similar adverts",
    contactDealer: "Contact the dealer",
    moreFromDealer: "More from this dealer",
    viewDealer: "View dealer",
    perDay: "/ day",
    available247: "Open 24/7",
    priceOnRequest: "Price on request",
    activeAdverts: { one: "1 advert", other: "{n} adverts" },
    emptyList: "No adverts here yet",
    save: "Save",
    saved: "Saved",
    featured: "Featured",
    latest: "Just listed",
    previousSlide: "Previous advert",
    nextSlide: "Next advert",
    pauseSlides: "Pause slideshow",
    playSlides: "Play slideshow",
    advertiseHere: "Feature your car here",
    filters: "Filters",
    categories: "Categories",
    allCategories: "All",
    moreFilters: "More filters",
    clearFilters: "Clear filters",
    sortBy: "Sort by",
    showResults: { one: "Show 1 result", other: "Show {n} results" },
    resultCount: { one: "1 advert", other: "{n} adverts" },
    earlierResults: "Show earlier adverts",
    any: "Any",
    recentlyViewed: "Recently viewed",
    search: "Search",
    rateLimited: "Too many searches at once. Wait a minute and try again.",
    loadError: "Couldn't load adverts. Check your connection and try again.",
    tryAgain: "Try again",
  },
  whatsappTemplate: "Hi, I'm interested in the {title} (Stock {stock}) I saw on carsfrancistown.com",
  lists: {
    vehicle_sale: {
      heading: "Cars for sale",
      searchLabel: "Search cars",
      searchPlaceholder: "Make, model or stock number",
      empty: "No cars match.",
    },
    rental: {
      heading: "Cars to rent",
      searchLabel: "Search rentals",
      searchPlaceholder: "Make, model or company",
      empty: "No rentals match.",
    },
    service: {
      heading: "Mechanics, towing and more",
      searchLabel: "Search services",
      searchPlaceholder: "Towing, tyres, panel beating",
      empty: "No services match.",
    },
    parts_offer: {
      heading: "Engines & parts",
      searchLabel: "Search engines and parts",
      searchPlaceholder: "Engine, part, make or shop",
      empty: "No parts adverts match.",
    },
  },
  dealers: {
    heading: "Local dealers",
    all: "All",
    empty: "No dealers of this kind yet.",
    advertsHeading: "Adverts",
    noAdverts: "This dealer has no live adverts right now.",
    goneHeading: "This dealer is no longer listed",
    goneBody: "Their adverts have been taken down. Browse other local dealers instead.",
    whatsappTemplate: "Hi, I found you on carsfrancistown.com",
  },
  saved: {
    heading: "Saved adverts",
    intro: "Adverts you saved on this phone or computer. Tap the heart on any advert to add it.",
    empty: "Nothing saved yet. Tap the heart on an advert to keep it here.",
    browse: "Browse cars",
    goneHeading: "No longer listed",
    goneBody: { one: "1 saved advert has ended.", other: "{n} saved adverts have ended." },
    removeGone: "Remove them",
    clear: "Clear saved list",
  },
  contact: {
    heading: "Contact us",
    body: "Questions about an advert? Contact the dealer on the advert directly. For advertising and anything else, reach us here.",
    phone: "Phone",
    whatsapp: "WhatsApp",
    email: "Email",
    address: "Address",
    hours: "Hours",
    map: "Open in maps",
    none: "Contact details are on their way. Meanwhile, contact dealers directly from their adverts.",
    whatsappMessage: "Hi, I have a question about carsfrancistown.com",
  },
  footer: {
    about: "The local marketplace for cars, rentals and motoring services in Francistown, Botswana.",
    links: [
      { to: "/p/about", label: "About" },
      { to: "/p/advertise", label: "Advertise with us" },
      { to: "/contact", label: "Contact" },
      { to: "/p/terms", label: "Terms" },
      { to: "/p/privacy", label: "Privacy" },
    ],
    copyright: "Cars Francistown, Francistown, Botswana",
  },
  notFound: {
    heading: "This page doesn't exist",
    body: "The link may be wrong, or the page was moved. Search for a car or pick a section.",
    button: "Go to the home page",
  },
  gone: {
    heading: "This advert has ended",
    body: "The dealer may still have it, or something similar.",
    similarHeading: "Similar adverts",
  },
  // Page titles and descriptions for search engines and link previews. The
  // site name is added by the title template in SEO settings.
  meta: {
    homeTitle: "Cars, rentals and motoring services in Francistown, Botswana",
    listTitle: "{heading} in Francistown, Botswana",
    listDescription: "{heading} in Francistown, Botswana, from local dealers and businesses. Contact them directly by phone or WhatsApp.",
    vehicleTitle: "{title} for sale in Francistown",
    rentalTitle: "{title} for hire in Francistown",
    otherTitle: "{title} in Francistown",
    advertDescription: "{summary} from {dealer} in Francistown, Botswana. Stock {stock}. Call or WhatsApp the dealer directly.",
    dealersTitle: "Car dealers, car hire, mechanics and parts shops in Francistown",
    dealerTitle: "{name} in Francistown",
    dealerDescription: "{name}, {type} in Francistown, Botswana. See their live adverts and call or WhatsApp them directly.",
  },
} as const;

/** The defaults' shape with every literal widened to string or boolean, so saved text fits it. */
type Widen<T> = T extends string ? string : T extends boolean ? boolean : T extends readonly (infer U)[] ? Widen<U>[] : { [K in keyof T]: Widen<T[K]> };

export type SiteText = Widen<typeof raw>;
export const siteDefaults: SiteText = raw as unknown as SiteText;

export const HOME_SECTIONS = ["vehicles", "recent", "rentals", "services", "dealers", "advertise"] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

/** "{n} adverts" with n = 3 → "3 adverts". */
export function plural(t: { one: string; other: string }, n: number): string {
  return (n === 1 ? t.one : t.other).replace("{n}", n.toLocaleString("en-US"));
}

export function whatsappMessage(title: string, stock: string, template: string = siteDefaults.whatsappTemplate): string {
  return template.replace("{title}", title).replace("{stock}", stock);
}

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/**
 * Lays saved values over defaults. Only keys the defaults have are taken, and
 * only when the saved value has the same kind (text over text, list over list),
 * so an old or damaged settings row can never break the page.
 */
export function mergeText<T>(defaults: T, saved: unknown): T {
  if (saved == null) return defaults;
  if (Array.isArray(defaults)) return (Array.isArray(saved) ? saved : defaults) as T;
  if (typeof defaults === "object" && defaults !== null) {
    if (typeof saved !== "object" || Array.isArray(saved)) return defaults;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(defaults)) out[k] = mergeText(v, (saved as Record<string, unknown>)[k]);
    return out as T;
  }
  return (typeof saved === typeof defaults ? saved : defaults) as T;
}

/** Only the values that differ from the defaults (what gets stored). */
export function diffText(defaults: unknown, value: unknown): Json | undefined {
  if (Array.isArray(defaults) || typeof defaults !== "object" || defaults === null) {
    return JSON.stringify(defaults) === JSON.stringify(value) ? undefined : (value as Json);
  }
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(defaults)) {
    const d = diffText(v, (value as Record<string, unknown> | undefined)?.[k]);
    if (d !== undefined) out[k] = d;
  }
  return Object.keys(out).length ? out : undefined;
}
