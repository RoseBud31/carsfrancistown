import { useEffect } from "react";
import { Outlet, useLocation, useNavigationType } from "react-router";
import { SiteHeader } from "./components/SiteHeader";
import { SiteFooter } from "./components/SiteFooter";
import { SmartLink } from "./components/SmartLink";
import { ChatLauncher } from "./components/ChatLauncher";
import { settings } from "./site";
import { botswanaDay } from "../shared/format";

/** The Owner's announcement bar (on/off, text, optional link, brand colour or dark). */
function Announcement() {
  const a = settings.announcement;
  if (!a.show || !a.text.trim()) return null;
  const tone = a.tone === "dark" ? "night" : "field";
  return (
    <div className={`${tone} text-sm font-medium`}>
      <p className="wrap flex min-h-11 items-center py-2">
        {a.link ? (
          <SmartLink to={a.link} className="underline underline-offset-[0.25em]">
            {a.text}
          </SmartLink>
        ) : (
          a.text
        )}
      </p>
    </div>
  );
}

/** New pages open at the top; Back and Forward leave the browser to restore the position. */
function ScrollToTop() {
  const { pathname } = useLocation();
  const nav = useNavigationType();
  useEffect(() => {
    if (nav !== "POP") window.scrollTo(0, 0);
  }, [pathname, nav]);
  return null;
}

/**
 * Counts this browser once a Botswana day for the dashboard's visitor counter.
 * Only the date is kept, in this browser; the server stores a daily total.
 * Automated browsers (navigator.webdriver) are left out.
 */
function useCountVisit() {
  useEffect(() => {
    if (navigator.webdriver) return;
    const today = botswanaDay(Date.now());
    try {
      if (localStorage.getItem("cf-visit") === today) return;
      localStorage.setItem("cf-visit", today);
    } catch {
      /* storage blocked: count it anyway */
    }
    void fetch("/api/public/visit", { method: "POST", keepalive: true }).catch(() => {});
  }, []);
}

export function PublicLayout() {
  useCountVisit();
  return (
    <div className="flex min-h-dvh flex-col">
      <ScrollToTop />
      <a href="#main" className="btn btn-ink sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-6">
        Skip to content
      </a>
      <Announcement />
      <SiteHeader />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
      <ChatLauncher />
    </div>
  );
}
