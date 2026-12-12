import { formatPhone, normalizePhone, telHref } from "../../shared/phone";
import { SOCIAL_NETWORKS } from "../../shared/settings-defaults";
import { settings, site } from "../site";
import { SmartLink } from "./SmartLink";
import { Wordmark } from "./Wordmark";

export function SiteFooter() {
  const f = site.footer;
  const c = settings.contact;
  const phone = normalizePhone(c.phone);
  const socials = (Object.keys(SOCIAL_NETWORKS) as (keyof typeof SOCIAL_NETWORKS)[]).filter((k) => /^https:\/\//.test(settings.social[k]));
  return (
    <footer className="wrap pt-16 pb-10 lg:pt-24">
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-x-8">
        <div className="lg:col-span-6">
          <Wordmark />
          <p className="lead mt-6 max-w-[34ch]">{f.about}</p>
          {(phone || c.email) && (
            <p className="mt-4 flex flex-wrap gap-x-6">
              {phone && (
                <a href={telHref(phone)} className="link flex h-11 items-center tabular-nums">
                  {formatPhone(phone)}
                </a>
              )}
              {c.email && (
                <a href={`mailto:${c.email}`} className="link flex h-11 items-center break-all">
                  {c.email}
                </a>
              )}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-4 lg:col-span-5 lg:col-start-8">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-6">
              {f.links.map((l) => (
                <li key={l.to + l.label}>
                  <SmartLink to={l.to} className="link flex h-11 w-fit items-center">
                    {l.label}
                  </SmartLink>
                </li>
              ))}
            </ul>
          </nav>
          {socials.length > 0 && (
            <ul className="flex flex-wrap gap-x-6" aria-label="Social media">
              {socials.map((k) => (
                <li key={k}>
                  <SmartLink to={settings.social[k]} className="link flex h-11 w-fit items-center text-muted">
                    {SOCIAL_NETWORKS[k]}
                  </SmartLink>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <p className="label mt-16 font-normal text-muted">
        © {new Date().getFullYear()} {f.copyright}
      </p>
    </footer>
  );
}
