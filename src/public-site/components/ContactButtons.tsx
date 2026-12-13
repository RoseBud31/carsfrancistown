import { useEffect, useRef, useState } from "react";
import { MessageCircle, Phone } from "lucide-react";
import type { ContactNumber } from "../../shared/types";
import { formatPhone, telHref, whatsappHref } from "../../shared/phone";
import { site } from "../site";

const L = site.labels;

/** Every number listed, each with Call and/or WhatsApp per its flags. */
export function ContactList({ contacts, message, className = "" }: { contacts: ContactNumber[]; message: string; className?: string }) {
  return (
    <ul className={`flex flex-col gap-5 ${className}`}>
      {contacts.map((n) => (
        <li key={n.phone} className="flex flex-col gap-2">
          <span className="text-lg font-medium tabular-nums">{formatPhone(n.phone)}</span>
          <div className="grid grid-cols-2 gap-2">
            {n.call && (
              <a href={telHref(n.phone)} className={`btn btn-ink ${n.whatsapp ? "" : "col-span-2"}`}>
                <Phone className="size-[18px]" strokeWidth={1.75} aria-hidden />
                {L.call}
              </a>
            )}
            {n.whatsapp && (
              <a href={whatsappHref(n.phone, message)} target="_blank" rel="noopener" className={`btn btn-yellow ${n.call ? "" : "col-span-2"}`}>
                <MessageCircle className="size-[18px]" strokeWidth={1.75} aria-hidden />
                {L.whatsapp}
              </a>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * The numbers as plain text, for small screens where the sticky bar already
 * carries the Call and WhatsApp buttons. A second number stays reachable: it
 * is a tap-to-call link, with a quiet WhatsApp link when it has WhatsApp.
 */
export function ContactNumbers({ contacts, message, className = "" }: { contacts: ContactNumber[]; message: string; className?: string }) {
  return (
    <ul className={`flex flex-col gap-1 ${className}`}>
      {contacts.map((n) => (
        <li key={n.phone} className="flex flex-wrap items-center gap-x-5">
          {n.call ? (
            <a href={telHref(n.phone)} className="link inline-flex h-11 items-center text-lg font-medium tabular-nums">
              {formatPhone(n.phone)}
            </a>
          ) : (
            <span className="flex h-11 items-center text-lg font-medium tabular-nums">{formatPhone(n.phone)}</span>
          )}
          {n.whatsapp && (
            <a href={whatsappHref(n.phone, message)} target="_blank" rel="noopener" className="link inline-flex h-11 items-center text-sm">
              {L.whatsapp}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * Sticky bar at the bottom of the screen on mobile: the first Call and first
 * WhatsApp number. It steps aside while the footer is on screen.
 */
export function StickyContactBar({ contacts, message }: { contacts: ContactNumber[]; message: string }) {
  const call = contacts.find((n) => n.call);
  const wa = contacts.find((n) => n.whatsapp);
  const [hidden, setHidden] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const footer = document.querySelector("footer");
    if (!footer || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting), { rootMargin: "0px 0px -40px 0px" });
    io.observe(footer);
    return () => io.disconnect();
  }, []);
  // Lets the chat button sit above the bar while it is showing.
  const shown = !hidden && Boolean(call || wa);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-dock", shown);
    return () => document.documentElement.removeAttribute("data-dock");
  }, [shown]);
  if (!call && !wa) return null;
  return (
    <>
      {/* Keeps the end of the page clear of the bar. */}
      <div ref={sentinel} className="h-20 lg:hidden" aria-hidden />
      <div
        className={`fixed inset-x-0 bottom-0 z-[200] border-t border-rule bg-paper px-4 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] transition-transform duration-200 lg:hidden motion-reduce:transition-none ${hidden ? "translate-y-full" : ""}`}
      >
        <div className="mx-auto grid max-w-xl grid-cols-2 gap-2">
          {call && (
            <a href={telHref(call.phone)} className={`btn btn-ink ${wa ? "" : "col-span-2"}`} tabIndex={hidden ? -1 : undefined}>
              <Phone className="size-5" strokeWidth={1.75} aria-hidden />
              {L.call}
            </a>
          )}
          {wa && (
            <a
              href={whatsappHref(wa.phone, message)}
              target="_blank"
              rel="noopener"
              className={`btn btn-yellow ${call ? "" : "col-span-2"}`}
              tabIndex={hidden ? -1 : undefined}
            >
              <MessageCircle className="size-5" strokeWidth={1.75} aria-hidden />
              {L.whatsapp}
            </a>
          )}
        </div>
      </div>
    </>
  );
}
