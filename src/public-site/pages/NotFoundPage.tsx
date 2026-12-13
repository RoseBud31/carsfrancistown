import { useEffect } from "react";
import { Link, useNavigate } from "react-router";
import { LISTING_TYPES, LISTING_TYPE_PATH } from "../../shared/constants";
import { pageTitle } from "../lib/page";
import { site } from "../site";
import { SearchBox } from "../components/SearchBox";

/** Friendly 404: says what happened, offers search and the four sections. */
export function NotFoundPage() {
  const t = site.notFound;
  const navigate = useNavigate();
  useEffect(() => {
    document.title = pageTitle(t.heading);
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex";
    document.head.append(m);
    return () => m.remove();
  }, [t.heading]);
  return (
    <div className="wrap py-(--section-gap-s)">
      <h1 className="max-w-[16ch] text-display-s leading-none">{t.heading}</h1>
      <p className="lead mt-4 max-w-[44ch]">{t.body}</p>
      <SearchBox
        className="mt-8 max-w-[32rem]"
        label={site.home.searchLabel}
        placeholder={site.home.searchPlaceholder}
        onSearch={(q) => navigate(q ? `/vehicles?q=${encodeURIComponent(q)}` : "/vehicles")}
      />
      <ul className="mt-10 flex flex-wrap gap-x-6">
        {LISTING_TYPES.map((type) => (
          <li key={type}>
            <Link to={`/${LISTING_TYPE_PATH[type]}`} className="link flex h-11 items-center font-medium">
              {site.home.quickLinks[type].label}
            </Link>
          </li>
        ))}
        <li>
          <Link to="/" className="link flex h-11 items-center font-medium">
            {t.button}
          </Link>
        </li>
      </ul>
    </div>
  );
}

/**
 * The page's data didn't load (no signal, or the server had a problem). Not a
 * 404: the page may well exist, so it offers to try again.
 */
export function LoadErrorPage({ code }: { code: number }) {
  return (
    <div className="wrap py-(--section-gap-s)" role="alert">
      <h1 className="max-w-[16ch] text-display-s leading-none">{code === 429 ? "Please wait a moment" : "This page didn't load"}</h1>
      <p className="lead mt-4 max-w-[44ch]">
        {code === 429 ? site.labels.rateLimited : "Check your connection and try again."}
      </p>
      <button type="button" className="btn btn-ink mt-8" onClick={() => window.location.reload()}>
        {site.labels.tryAgain}
      </button>
    </div>
  );
}
