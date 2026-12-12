// A small Markdown renderer for the owner's content pages. It builds React
// elements directly (never HTML strings), so page text can't inject markup.
// Supports headings (#, ##, ###), paragraphs, - and 1. lists, **bold**,
// _emphasis_ / *emphasis* and [links](url) to http(s), mailto:, tel: or site paths.
import type { ReactNode } from "react";
import { Link } from "react-router";

const SAFE_URL = /^(https?:\/\/|mailto:|tel:|\/(?!\/))/i;

function inline(text: string, key = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|_([^_]+)_|\*([^*]+)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${n++}`;
    if (m[1] != null) {
      const href = m[2];
      if (!SAFE_URL.test(href)) out.push(m[1]);
      else if (href.startsWith("/"))
        out.push(
          <Link key={k} to={href} className="link">
            {inline(m[1], k)}
          </Link>,
        );
      else
        out.push(
          <a key={k} href={href} className="link" rel="noopener" target={href.startsWith("http") ? "_blank" : undefined}>
            {inline(m[1], k)}
          </a>,
        );
    } else if (m[3] != null) out.push(<strong key={k}>{inline(m[3], k)}</strong>);
    else out.push(<em key={k}>{inline(m[4] ?? m[5], k)}</em>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ source, className = "" }: { source: string; className?: string }) {
  const blocks = source.replace(/\r\n?/g, "\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className={`flex max-w-[65ch] flex-col gap-5 ${className}`}>
      {blocks.map((b, i) => {
        const h = /^(#{1,3})\s+(.*)$/.exec(b);
        if (h) {
          const text = inline(h[2], `h${i}`);
          if (h[1].length === 1) return <h2 key={i} className="mt-4 text-2xl leading-none">{text}</h2>;
          return <h3 key={i} className="mt-2 text-title">{text}</h3>;
        }
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
          return (
            <ul key={i} className="flex list-disc flex-col gap-2 pl-5">
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*[-*]\s+/, ""), `u${i}-${j}`)}</li>
              ))}
            </ul>
          );
        }
        if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
          return (
            <ol key={i} className="flex list-decimal flex-col gap-2 pl-5">
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*\d+[.)]\s+/, ""), `o${i}-${j}`)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {inline(l, `p${i}-${j}`)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
