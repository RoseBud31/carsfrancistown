import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { SmartLink } from "./SmartLink";
import { Heart, Menu, X } from "lucide-react";
import { site } from "../site";
import { saved } from "../lib/stock-list";
import { Wordmark } from "./Wordmark";

const navLink = ({ isActive }: { isActive: boolean }) =>
  `flex h-11 items-center text-md font-medium underline-offset-[0.45em] ${
    isActive ? "underline decoration-2" : "no-underline decoration-1 hover:underline"
  }`;

/** Heart with the number of saved adverts, always in the bar. */
function SavedLink() {
  const n = saved.use().length;
  const label = n ? `${site.labels.saved} (${n})` : site.labels.saved;
  return (
    <Link to="/saved" className="flex h-11 min-w-11 items-center justify-center gap-1.5 font-medium" aria-label={label}>
      <Heart className="size-5" strokeWidth={1.75} fill={n ? "currentColor" : "none"} aria-hidden />
      {n > 0 && <span className="tabular-nums">{n}</span>}
    </Link>
  );
}

const NAV = site.nav.filter((n) => n.show);

/** A nav item: router links keep the active underline; outside links open in a new tab. */
function NavItem({ to, label, className }: { to: string; label: string; className: (s: { isActive: boolean }) => string }) {
  if (to.startsWith("/") && !to.startsWith("//")) {
    return (
      <NavLink to={to} className={className}>
        {label}
      </NavLink>
    );
  }
  return (
    <SmartLink to={to} className={className({ isActive: false })}>
      {label}
    </SmartLink>
  );
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className="relative z-20">
      <div className="wrap flex h-16 items-center gap-6 lg:h-20">
        <Wordmark />

        <nav aria-label="Main" className="ml-auto hidden lg:block">
          <ul className="flex items-center gap-7">
            {NAV.map((n) => (
              <li key={n.to}>
                <NavItem to={n.to} label={n.label} className={navLink} />
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <SavedLink />
          <button
            type="button"
            className="-mr-3 grid size-11 place-items-center lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-6" strokeWidth={1.75} aria-hidden /> : <Menu className="size-6" strokeWidth={1.75} aria-hidden />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Main" className="wrap pb-6 lg:hidden">
          <ul className="flex flex-col">
            {NAV.map((n) => (
              <li key={n.to}>
                <NavItem
                  to={n.to}
                  label={n.label}
                  className={({ isActive }) =>
                    `flex h-14 items-center font-display text-2xl font-bold tracking-[-0.03em] ${isActive ? "underline decoration-[3px] underline-offset-[0.2em]" : ""}`
                  }
                />
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
