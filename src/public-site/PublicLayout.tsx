import { useEffect } from "react";
import { Outlet, useLocation, useNavigationType } from "react-router";
import { SiteHeader } from "./components/SiteHeader";
import { SiteFooter } from "./components/SiteFooter";
import { SmartLink } from "./components/SmartLink";
import { ChatLauncher } from "./components/ChatLauncher";
import { settings } from "./site";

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

export function PublicLayout() {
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
