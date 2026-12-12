// The page shown at /admin when Access let someone through but they aren't an
// active dashboard user (403), or when there's no Access identity at all (401,
// which only happens if Access is misconfigured or in local development).
// Plain server HTML: no app bundle for people who can't use it.
import { NOT_AUTHORISED_MESSAGE } from "./auth";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export function adminBlockedPage(opts: { status: 401 | 403; email?: string; devUsers?: string[] }): Response {
  const heading = opts.status === 403 ? "You don\u2019t have access yet" : "Sign in to the dashboard";
  const body =
    opts.status === 403
      ? `You\u2019re signed in as <strong>${esc(opts.email ?? "")}</strong>, but that email isn\u2019t on the dashboard\u2019s list. ${esc(NOT_AUTHORISED_MESSAGE)}`
      : "The dashboard is behind Cloudflare Access. Open it from carsfrancistown.com/admin and sign in with the one-time code sent to your email.";
  const dev = opts.devUsers?.length
    ? `<p class="dev">Development: sign in as ${opts.devUsers
        .map((e) => `<a href="/api/dev/login-as?email=${encodeURIComponent(e)}">${esc(e)}</a>`)
        .join(" ")}</p>`
    : "";

  const html = `<!doctype html>
<html lang="en-BW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${heading} | Cars Francistown</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
  :root { --paper: oklch(97.5% 0.005 90); --ink: oklch(19% 0.022 266); --muted: oklch(47% 0.016 266); --field: oklch(86.5% 0.177 90.4); }
  @font-face { font-family: "Radio Canada Big"; src: url("/fonts/radio-canada-big.woff2") format("woff2"); font-weight: 400 700; font-display: swap; }
  @font-face { font-family: "Radio Canada"; src: url("/fonts/radio-canada.woff2") format("woff2"); font-weight: 300 700; font-display: swap; }
  html, body { overflow-x: clip; }
  body { margin: 0; background: var(--paper); color: var(--ink); font: 1.0625rem/1.5 "Radio Canada", system-ui, sans-serif; }
  main { max-width: 40rem; padding: 64px 24px; }
  .mark { display: inline-grid; grid-template-columns: auto auto; column-gap: 8px; align-items: center; font: 1.0625rem/0.92 "Radio Canada Big", system-ui, sans-serif; text-decoration: none; }
  .mark::before { content: ""; grid-row: span 2; align-self: stretch; aspect-ratio: 1; background: var(--field); }
  .mark b { font-weight: 700; } .mark span { font-weight: 400; }
  h1 { margin: 48px 0 16px; font: 700 clamp(2.25rem, 4vw + 0.5rem, 3.5rem)/1 "Radio Canada Big", system-ui, sans-serif; letter-spacing: -0.035em; text-wrap: balance; }
  p { margin: 0 0 16px; max-width: 60ch; }
  a { color: inherit; text-underline-offset: 0.28em; }
  a:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
  .dev { margin-top: 40px; color: var(--muted); font-size: 0.875rem; }
  .dev a { display: inline-block; margin-right: 12px; }
</style>
</head>
<body>
<main>
  <a class="mark" href="/" aria-label="Cars Francistown, home"><b>Cars</b><span>Francistown</span></a>
  <h1>${heading}</h1>
  <p>${body}</p>
  <p><a href="/">Go to the website</a></p>
  ${dev}
</main>
</body>
</html>`;

  return new Response(html, {
    status: opts.status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}
