// Paid placement in the home page slideshow. Payment is arranged offline; this
// only sets how long the advert is shown there. Days add to a running placement.
import { useState } from "react";
import { formatDate } from "../../shared/format";
import { api, ApiError } from "../api";

const CHOICES = [7, 14, 30] as const;

export function FeaturePanel({ id, live, featuredUntil }: { id: number; live: boolean; featuredUntil: number | null }) {
  const [until, setUntil] = useState(featuredUntil);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = until != null && until > Date.now();

  const set = async (days: number) => {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ featured_until: number | null }>(`/listings/${id}/feature`, { method: "POST", body: { days } });
      setUntil(r.featured_until);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  if (!live && !running) return null;
  return (
    <section aria-labelledby="feature-h" className="mt-6 max-w-[44rem] border-t border-rule pt-4">
      <h2 id="feature-h" className="label">Home page slideshow</h2>
      <p className="mt-1 text-sm" aria-live="polite">
        {running ? `Shown in the slideshow until ${formatDate(until!)}` : "Not in the slideshow. Feature it once the dealer has paid."}
        {running && !live && ". Hidden while the advert isn't live."}
      </p>
      {live && (
        <div className="mt-3 flex flex-wrap gap-2">
          {CHOICES.map((d) => (
            <button key={d} type="button" className="btn btn-sm btn-line" disabled={busy} onClick={() => set(d)}>
              {running ? `Add ${d} days` : `Feature for ${d} days`}
            </button>
          ))}
          {running && (
            <button type="button" className="btn btn-sm btn-line" disabled={busy} onClick={() => set(0)}>
              Remove from slideshow
            </button>
          )}
        </div>
      )}
      {error && <p className="field-error mt-2" role="alert">{error}</p>}
    </section>
  );
}
