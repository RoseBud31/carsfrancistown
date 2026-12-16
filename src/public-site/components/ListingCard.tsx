import { Link } from "react-router";
import { MessageCircle } from "lucide-react";
import type { ListingCardData } from "../../shared/types";
import { whatsappHref } from "../../shared/phone";
import { site, advertMessage } from "../site";
import { imgSrc } from "../../shared/img";
import { prefetch } from "../lib/api";
import { listingApi } from "../../shared/page-data";
import { cardSpecs, listedText, listingHref, priceText } from "../lib/listing";
import { StockTag } from "./Wordmark";
import { SaveButton } from "./SaveButton";

/** Starts loading the advert's data when its card is about to be opened. */
export function prefetchListing(stock: string) {
  prefetch(listingApi(stock));
}

/**
 * An advert in a catalogue grid: nothing boxed. The photo with the save heart,
 * the stock number, title, the price at display size, specs and the dealer.
 * The WhatsApp button is the card's one yellow surface.
 */
export function ListingCard({ item, priority = false }: { item: ListingCardData; priority?: boolean }) {
  const href = listingHref(item.type, item.stock_number);
  const listed = listedText(item.published_at, item.renewed_at);
  const price = priceText(item);
  const isVehicle = item.type === "vehicle_sale" || item.type === "rental";
  const warm = () => prefetchListing(item.stock_number);

  return (
    <article className="group relative flex min-w-0 flex-col" onPointerEnter={warm} onTouchStart={warm} onFocus={warm}>
      <div className="relative aspect-4/3 overflow-hidden rounded-(--radius-card) bg-paper-2">
        {item.thumb && (
          <img
            src={imgSrc(item.thumb)}
            width={item.thumb_w ?? 480}
            height={item.thumb_h ?? 360}
            alt=""
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            decoding={priority ? "auto" : "async"}
            className="size-full object-cover"
          />
        )}
        <SaveButton stock={item.stock_number} title={item.title} className="absolute top-0 right-0 z-10" />
      </div>

      <StockTag stock={item.stock_number} className="mt-3 self-start" />

      <h3 className="mt-1.5 line-clamp-2 font-display text-lg leading-[1.15] font-bold tracking-[-0.02em]">
        <Link
          to={href}
          className="decoration-2 underline-offset-[0.2em] group-hover:underline after:absolute after:inset-0 outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-focus"
        >
          {item.title}
        </Link>
      </h3>
      {(item.type === "service" || item.type === "parts_offer") && item.service_category && <p className="truncate text-sm text-muted">{item.service_category}</p>}

      {price && <p className="figure-xl mt-2 text-xl sm:text-2xl">{price}</p>}

      {isVehicle && (
        <ul className="mt-2 flex flex-wrap gap-x-3 text-sm text-muted">
          {cardSpecs(item).map((s) => (
            <li key={s.key}>{s.text}</li>
          ))}
        </ul>
      )}
      {item.type === "service" && item.available_24_7 === 1 && (
        <p className="mt-2 w-fit text-sm font-medium">{site.labels.available247}</p>
      )}

      <div className="mt-auto flex items-end justify-between gap-2 pt-3">
        <div className="min-w-0 text-sm">
          <p className="truncate">{item.dealer_name}</p>
          <time className="block text-muted" dateTime={new Date(item.renewed_at ?? item.published_at).toISOString()} title={listed.full}>
            {listed.short}
          </time>
        </div>
        {item.whatsapp && (
          <a
            href={whatsappHref(item.whatsapp, advertMessage(item.title, item.stock_number))}
            target="_blank"
            rel="noopener"
            aria-label={`WhatsApp ${item.dealer_name} about ${item.title}`}
            className="btn btn-yellow relative z-10 size-11 min-h-0 shrink-0 p-0"
          >
            <MessageCircle className="size-5" strokeWidth={1.75} aria-hidden />
          </a>
        )}
      </div>
    </article>
  );
}

export function ListingCardSkeleton() {
  return (
    <div aria-hidden>
      <div className="aspect-4/3 rounded-(--radius-card) bg-paper-2" />
      <div className="mt-3 h-6 w-20 bg-paper-2" />
      <div className="mt-2 h-5 w-3/4 bg-paper-2" />
      <div className="mt-2 h-7 w-1/2 bg-paper-2" />
    </div>
  );
}

/** The catalogue grid used on every list page. */
export const CARD_GRID = "grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-8 lg:grid-cols-4 lg:gap-y-14";
