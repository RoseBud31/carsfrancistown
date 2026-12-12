import { Heart } from "lucide-react";
import { saved } from "../lib/stock-list";
import { site } from "../site";

const L = site.labels;

/** Heart toggle that adds an advert to the visitor's saved list (this browser only). */
export function SaveButton({ stock, title, className = "", withText = false }: { stock: string; title: string; className?: string; withText?: boolean }) {
  const list = saved.use();
  const on = list.includes(stock);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={withText ? undefined : `${L.save} ${title}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        saved.toggle(stock);
      }}
      className={`save-btn ${withText ? "save-btn-text" : ""} ${className}`}
    >
      <Heart className="size-5" strokeWidth={1.75} fill={on ? "currentColor" : "none"} aria-hidden />
      {withText && <span>{on ? L.saved : L.save}</span>}
    </button>
  );
}
