import { Link } from "react-router";

/** A screen this role can't open. The API refuses the same actions with 403. */
export function Forbidden() {
  return (
    <section>
      <h1 className="text-display-s leading-none">Only the owner can open this</h1>
      <p className="mt-4 max-w-[52ch]">Ask the owner if you need something changed here.</p>
      <Link to="/admin" className="btn btn-ink btn-sm mt-8">
        Back to the dashboard
      </Link>
    </section>
  );
}

export function NotFound() {
  return (
    <section>
      <h1 className="text-display-s leading-none">This page doesn't exist</h1>
      <Link to="/admin" className="btn btn-ink btn-sm mt-8">
        Back to the dashboard
      </Link>
    </section>
  );
}
