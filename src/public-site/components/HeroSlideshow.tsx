// Home page slideshow. Shows paid featured adverts; when none are running it
// shows the latest cars, labelled "Just listed" so nothing is passed off as an
// advert someone paid for. Swipe works through CSS scroll-snap; script adds
// the buttons and the timer. The timer never runs with reduced motion, and
// stops on hover, on focus, when paused, or when the tab is hidden.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { imgSrc, photoSrcSet } from "../../shared/img";
import { site } from "../site";
import type { HeroSlides } from "../../shared/types";
import type { FetchState } from "../lib/api";
import { listingHref, priceText } from "../lib/listing";
import { prefetchListing } from "./ListingCard";

const L = site.labels;
const INTERVAL = 6000;

export function HeroSlideshow({ state, fallbackImage = "" }: { state: FetchState<HeroSlides>; fallbackImage?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false); // hover or focus inside
  const [reduced, setReduced] = useState(false);
  // Photos for the other slides wait until the page has loaded, so they don't
  // compete with the first photo and the page's own files on a slow connection.
  const [later, setLater] = useState(false);
  useEffect(() => {
    const go = () => setLater(true);
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => window.removeEventListener("load", go);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const set = () => setReduced(mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  const slides = state.status === "ok" ? state.data.items : [];
  const featured = state.status === "ok" && state.data.featured;
  const count = slides.length;
  const auto = count > 1 && !reduced;

  const go = (i: number) => {
    const el = track.current;
    if (!el || !count) return;
    const n = (i + count) % count;
    el.scrollTo({ left: n * el.clientWidth });
  };

  useEffect(() => {
    if (!auto || paused || held) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") go(index + 1);
    }, INTERVAL);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, paused, held, index, count]);

  // No paid adverts running and the Owner set a hero photo: show the photo.
  if (fallbackImage && (state.status === "error" || (state.status === "ok" && !featured))) {
    return (
      <figure>
        <img src={imgSrc(fallbackImage)} alt="" width={1600} height={1200} fetchPriority="high" className="aspect-4/3 w-full rounded-(--radius-card) object-cover lg:max-h-[calc(100svh-24rem)]" />
        <figcaption className="mt-4">
          <Link to={site.home.advertise.href} className="link flex h-11 w-fit items-center text-sm">
            {L.advertiseHere}
          </Link>
        </figcaption>
      </figure>
    );
  }
  if (state.status === "error" || (state.status === "ok" && count === 0)) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={featured ? L.featured : L.latest}
      className="relative"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHeld(false)}
    >
      {state.status === "loading" ? (
        <div aria-hidden>
          <div className="aspect-4/3 bg-paper/40 lg:max-h-[calc(100svh-24rem)]" />
          <div className="mt-4 h-[7.5rem]" />
        </div>
      ) : (
        <div
          ref={track}
          className="slides"
          aria-live={auto && !paused ? "off" : "polite"}
          onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        >
          {slides.map((s, i) => {
            const price = priceText(s);
            return (
              <div
                key={s.stock_number}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${count}`}
                aria-hidden={i !== index || undefined}
                inert={i !== index || undefined}
                className="group relative"
                onPointerEnter={() => prefetchListing(s.stock_number)}
              >
                <div className="aspect-4/3 overflow-hidden rounded-(--radius-card) bg-paper-2 lg:max-h-[calc(100svh-24rem)] lg:w-full">
                  {s.photo && (i === 0 || later) && (
                    <img
                      src={imgSrc(s.photo.full)}
                      srcSet={photoSrcSet(s.photo)}
                      sizes="(min-width: 1024px) 40vw, 100vw"
                      width={s.photo.width}
                      height={s.photo.height}
                      alt=""
                      loading={i === 0 ? "eager" : "lazy"}
                      fetchPriority={i === 0 ? "high" : undefined}
                      decoding={i === 0 ? "auto" : "async"}
                      className="size-full object-cover"
                    />
                  )}
                </div>
                <div className="mt-4 min-h-[7.5rem]">
                  <p className="text-sm font-medium">{featured ? L.featured : L.latest}</p>
                  <h2 className="mt-1 line-clamp-2 font-display text-2xl leading-[1.05] font-bold tracking-[-0.025em]">
                    <Link
                      to={listingHref(s.type, s.stock_number)}
                      className="decoration-2 underline-offset-[0.15em] outline-none group-hover:underline after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ink"
                    >
                      {s.title}
                    </Link>
                  </h2>
                  <p className="mt-2 flex flex-wrap items-baseline gap-x-4">
                    {price && <span className="figure-xl text-3xl">{price}</span>}
                    <span>{s.dealer_name}</span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-2">
        {count > 1 && (
          <>
            <button type="button" className="btn btn-ink size-11 min-h-0 p-0" onClick={() => go(index - 1)} aria-label={L.previousSlide}>
              <ChevronLeft className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
            <button type="button" className="btn btn-ink size-11 min-h-0 p-0" onClick={() => go(index + 1)} aria-label={L.nextSlide}>
              <ChevronRight className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
            {auto && (
              <button
                type="button"
                className="grid size-11 place-items-center"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? L.playSlides : L.pauseSlides}
              >
                {paused ? <Play className="size-5" strokeWidth={1.75} aria-hidden /> : <Pause className="size-5" strokeWidth={1.75} aria-hidden />}
              </button>
            )}
            <span className="ml-1 text-sm font-medium whitespace-nowrap tabular-nums">
              {index + 1} / {count}
            </span>
          </>
        )}
        <Link to={site.home.advertise.href} className="link flex h-11 w-full items-center text-sm sm:ml-auto sm:w-auto">
          {L.advertiseHere}
        </Link>
      </div>
    </section>
  );
}
