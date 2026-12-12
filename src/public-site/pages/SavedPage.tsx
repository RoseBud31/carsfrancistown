// /saved: the visitor's saved adverts (kept in this browser only).
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { plural } from "../../shared/site-defaults";
import { site } from "../site";
import type { CardsByStock } from "../../shared/types";
import { useApi } from "../lib/api";
import { useTitle } from "../lib/page";
import { saved } from "../lib/stock-list";
import { CARD_GRID, ListingCard, ListingCardSkeleton } from "../components/ListingCard";

const S = site.saved;

export function SavedPage() {
  useTitle(S.heading);
  const list = saved.use();
  // Look up the whole list once per visit; hearts toggled here just hide the card.
  const [initial] = useState(() => saved.get());
  const url = initial.length ? `/api/public/cards?stocks=${[...initial].sort().join(",")}` : null;
  const state = useApi<CardsByStock>(url);
  // Personal to this browser: keep it out of search engines.
  useEffect(() => {
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex";
    document.head.append(m);
    return () => m.remove();
  }, []);

  const order = new Map(list.map((s, i) => [s, i]));
  const items = state.status === "ok" ? state.data.items.filter((i) => order.has(i.stock_number)).sort((a, b) => order.get(a.stock_number)! - order.get(b.stock_number)!) : [];
  const gone = state.status === "ok" ? state.data.gone.filter((s) => order.has(s)) : [];

  return (
    <div className="wrap pt-6 pb-(--section-gap-s) lg:pt-10">
      <h1 className="text-display-s leading-none">{S.heading}</h1>
      <p className="lead mt-4 max-w-[46ch]">{S.intro}</p>

      {list.length === 0 ? (
        <div className="mt-10">
          <p className="text-lg">{S.empty}</p>
          <Link to="/vehicles" className="btn btn-ink mt-6">
            {S.browse}
          </Link>
        </div>
      ) : state.status === "loading" ? (
        <div className={`${CARD_GRID} mt-10`}>
          {list.slice(0, 4).map((s) => (
            <ListingCardSkeleton key={s} />
          ))}
        </div>
      ) : state.status === "error" ? (
        <p className="mt-10 text-lg">{site.labels.loadError}</p>
      ) : (
        <>
          {items.length > 0 && (
            <div className={`${CARD_GRID} mt-10`}>
              {items.map((it) => (
                <ListingCard key={it.stock_number} item={it} />
              ))}
            </div>
          )}
          {gone.length > 0 && (
            <section aria-labelledby="gone-h" className="mt-14 border-t border-rule pt-6">
              <h2 id="gone-h" className="text-title">
                {S.goneHeading}
              </h2>
              <p className="mt-2 text-muted">
                {plural(S.goneBody, gone.length)} <span className="tabular-nums">{gone.join(", ")}</span>
              </p>
              <button type="button" className="btn btn-line btn-sm mt-4" onClick={() => gone.forEach((s) => saved.remove(s))}>
                {S.removeGone}
              </button>
            </section>
          )}
          <button type="button" className="link mt-14 h-11 text-sm" onClick={() => saved.clear()}>
            {S.clear}
          </button>
        </>
      )}
    </div>
  );
}
