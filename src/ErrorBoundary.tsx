// Catches a page that fails to draw, so visitors get a way out instead of a
// blank screen. After a new deploy, a tab opened earlier asks for files that
// no longer exist (the chat window, the dashboard); that case reloads once to
// pick up the new version.
import { Component, type ReactNode } from "react";

const STALE = /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|error loading dynamically/i;
const RELOADED = "cf-reloaded-for-update";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (STALE.test(message)) {
      try {
        if (!sessionStorage.getItem(RELOADED)) {
          sessionStorage.setItem(RELOADED, "1");
          window.location.reload();
          return;
        }
      } catch {
        /* no sessionStorage: show the message below */
      }
    }
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="wrap py-16" role="alert">
        <h1 className="max-w-[16ch] text-display-s leading-none">Something went wrong</h1>
        <p className="lead mt-4 max-w-[44ch]">This page couldn't be shown. Reloading usually fixes it.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" className="btn btn-ink" onClick={() => window.location.reload()}>
            Reload the page
          </button>
          <a href="/" className="btn btn-line">
            Go to the home page
          </a>
        </div>
      </div>
    );
  }
}
