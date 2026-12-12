import { useEffect } from "react";
import { settings } from "../site";
import { fullTitle } from "../../shared/seo";

/** "Hilux 2019" → "Hilux 2019 | Cars Francistown", from the Owner's title template. */
export function pageTitle(title: string) {
  return fullTitle(settings.seo, title);
}

/** Sets the tab title on navigation. The Worker writes the same title into the HTML (shared/seo.ts). */
export function useTitle(title: string | null) {
  useEffect(() => {
    if (title != null) document.title = pageTitle(title);
  }, [title]);
}
