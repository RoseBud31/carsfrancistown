// Audit log (Owner): who did what, newest first.
import { useEffect, useState } from "react";
import { formatDateTime } from "../../shared/format";
import { api, ApiError } from "../api";

type Entry = {
  id: number;
  action: string;
  entity: string;
  entity_id: string | null;
  summary: string | null;
  created_at: number;
  user_email: string | null;
  user_name: string | null;
};

export function AuditScreen() {
  const [items, setItems] = useState<Entry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "idle" | "error">("loading");
  const [error, setError] = useState("");

  const load = (before?: number) => {
    setState("loading");
    api<{ items: Entry[]; next: number | null }>(`/audit${before ? `?before=${before}` : ""}`)
      .then((r) => {
        setItems((list) => (before ? [...list, ...r.items] : r.items));
        setNext(r.next);
        setState("idle");
      })
      .catch((e: ApiError) => {
        setError(e.message);
        setState("error");
      });
  };
  useEffect(() => load(), []);

  return (
    <section>
      <h1 className="text-display-s leading-none">Audit log</h1>
      <p className="mt-4 max-w-[56ch] text-muted">Every change made in the dashboard, newest first. Entries are kept for 180 days.</p>

      {state === "error" && (
        <p role="alert" className="mt-6 text-error">
          {error}
        </p>
      )}
      {items.length === 0 && state === "idle" && <p className="mt-8">Nothing has been changed yet.</p>}

      {items.length > 0 && (
        <table className="mt-8 w-full border-collapse text-left">
          <thead className="max-md:visually-hidden">
            <tr className="border-b border-rule text-sm text-muted">
              <th scope="col" className="py-2 pr-6 font-medium whitespace-nowrap">
                When
              </th>
              <th scope="col" className="py-2 pr-6 font-medium whitespace-nowrap">
                Who
              </th>
              <th scope="col" className="py-2 font-medium whitespace-nowrap">
                What
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id} className="grid border-b border-rule py-3 md:table-row md:py-0">
                <td className="text-sm text-muted tabular-nums md:py-3 md:pr-6 md:align-top md:whitespace-nowrap">{formatDateTime(a.created_at)}</td>
                <td className="font-medium md:py-3 md:pr-6 md:align-top">{a.user_name || a.user_email || "System"}</td>
                <td className="md:py-3 md:align-top">{a.summary ?? `${a.action} ${a.entity} ${a.entity_id ?? ""}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {next && (
        <button type="button" className="btn btn-ink btn-sm mt-8" onClick={() => load(next)} disabled={state === "loading"}>
          {state === "loading" ? "Loading…" : "Show older"}
        </button>
      )}
    </section>
  );
}
