import { Link } from "react-router";
import { imgSrc } from "../../shared/img";
import { settings, site } from "../site";

/**
 * The Owner's logo when one is uploaded (a separate small one on phones if
 * given); otherwise the name in two lines beside a brand-colour square.
 */
export function Wordmark({ className = "" }: { className?: string }) {
  const { name, wordmark } = site.brand;
  const { logo, logoMobile } = settings.theme;
  if (logo || logoMobile) {
    return (
      <Link to="/" className={`flex items-center py-2 ${className}`} aria-label={`${name}, home`}>
        {logoMobile && <img src={imgSrc(logoMobile)} alt="" className={`h-10 w-auto max-w-40 object-contain ${logo ? "sm:hidden" : ""}`} />}
        {logo && <img src={imgSrc(logo)} alt="" className={`h-10 w-auto max-w-56 object-contain lg:h-12 ${logoMobile ? "hidden sm:block" : ""}`} />}
      </Link>
    );
  }
  return (
    <Link to="/" className={`wordmark py-2 ${className}`} aria-label={`${name}, home`}>
      <b>{wordmark[0]}</b>
      <span>{wordmark[1]}</span>
    </Link>
  );
}

/** The stock number: ink text over a short yellow bar. Stock numbers appear nowhere else in this style. */
export function StockTag({ stock, large = false, className = "" }: { stock: string; large?: boolean; className?: string }) {
  return (
    <span className={`stock ${large ? "stock-lg" : ""} ${className}`}>
      <span className="visually-hidden">{site.labels.stock} </span>
      {stock}
    </span>
  );
}
