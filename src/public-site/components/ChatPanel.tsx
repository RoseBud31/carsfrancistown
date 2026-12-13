// The chat window (brief 12): a dialog that streams the assistant's reply.
// Loaded only when someone opens the chat. The conversation lasts for the
// browser tab (sessionStorage) and is never stored on the server.
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowUp, MessageCircle, RotateCcw, X } from "lucide-react";
import { CHAT_LIMITS, STOCK_IN_TEXT, type ChatCard, type ChatEvent, type ChatMessage } from "../../shared/chat";
import { whatsappHref } from "../../shared/phone";
import { settings } from "../site";

interface Entry extends ChatMessage {
  cards?: ChatCard[];
  /** Set when the reply failed or a limit was hit; shown instead of (or after) the text. */
  error?: string;
}

const STORE = "cf-chat";

function loadEntries(): Entry[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(STORE) ?? "[]") as Entry[];
    return Array.isArray(v) ? v.slice(-CHAT_LIMITS.turns * 2) : [];
  } catch {
    return [];
  }
}

/** Reads the reply stream and calls onEvent for each event. */
async function readEvents(res: Response, onEvent: (ev: ChatEvent) => void) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      try {
        onEvent(JSON.parse(line.slice(5)) as ChatEvent);
      } catch {
        /* a broken line is skipped */
      }
    }
  }
}

/** The reply as text, with stock numbers of real adverts turned into links. */
function ReplyText({ text, cards, onNavigate }: { text: string; cards?: ChatCard[]; onNavigate: () => void }) {
  const clean = text.replace(/\*\*|__/g, "").replace(/^\s*[*-]\s+/gm, "• ");
  const byStock = new Map((cards ?? []).map((c) => [c.stock_number, c]));
  const parts: ReactNode[] = [];
  let at = 0;
  for (const m of clean.matchAll(STOCK_IN_TEXT)) {
    const card = byStock.get(m[0].toUpperCase());
    if (!card) continue;
    parts.push(clean.slice(at, m.index));
    parts.push(
      <Link key={m.index} to={card.url} className="link stock-link" onClick={onNavigate}>
        {card.stock_number}
      </Link>,
    );
    at = m.index! + m[0].length;
  }
  parts.push(clean.slice(at));
  return <p className="whitespace-pre-line">{parts}</p>;
}

function Cards({ items, onNavigate }: { items: ChatCard[]; onNavigate: () => void }) {
  return (
    <ul className="mt-3 flex flex-col border-t border-rule">
      {items.map((c) => (
        <li key={c.stock_number} className="border-b border-rule">
          <Link to={c.url} onClick={onNavigate} className="chat-card">
            <span className="min-w-0">
              <span className="block truncate font-medium">{c.title}</span>
              <span className="block truncate text-sm text-muted">{c.dealer}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block font-medium tabular-nums">{c.price ?? "Ask"}</span>
              <span className="block text-sm text-muted">{c.stock_number}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function ChatPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [entries, setEntries] = useState<Entry[]>(loadEntries);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const inputId = useId();
  const { assistantName, welcome } = settings.chat;
  const whatsapp = settings.contact.whatsapp;
  const turns = entries.filter((e) => e.role === "user").length;
  const full = turns >= CHAT_LIMITS.turns;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      input.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(entries));
    } catch {
      /* private mode: the chat still works, it just isn't kept */
    }
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [entries]);

  useEffect(() => () => abort.current?.abort(), []);

  const update = (fn: (last: Entry) => Entry) => setEntries((all) => [...all.slice(0, -1), fn(all[all.length - 1])]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = draft.trim().slice(0, CHAT_LIMITS.userChars);
    if (!text || busy || full) return;
    const history: ChatMessage[] = [...entries.filter((m) => m.content && !m.error), { role: "user" as const, content: text }].map(({ role, content }) => ({ role, content }));
    setEntries((all) => [...all, { role: "user", content: text }, { role: "assistant", content: "" }]);
    setDraft("");
    setBusy(true);
    abort.current = new AbortController();
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history }),
        signal: abort.current.signal,
      });
      if (!res.ok || !res.body) {
        const ev = (await res.json().catch(() => null)) as ChatEvent | null;
        update((m) => ({ ...m, error: ev?.type === "error" ? ev.message : "The chat is busy right now. Please call or WhatsApp us instead." }));
        return;
      }
      await readEvents(res, (ev) => {
        if (ev.type === "text") update((m) => ({ ...m, content: m.content + ev.text }));
        else if (ev.type === "cards") update((m) => ({ ...m, cards: ev.items }));
        else if (ev.type === "error") update((m) => ({ ...m, error: ev.message }));
      });
    } catch (err) {
      if ((err as Error).name !== "AbortError") update((m) => ({ ...m, error: "The connection dropped. Check your signal and try again." }));
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  function restart() {
    abort.current?.abort();
    setEntries([]);
    setBusy(false);
    input.current?.focus();
  }

  const left = CHAT_LIMITS.userChars - draft.length;

  return (
    <dialog
      ref={dialog}
      className="chat-panel"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-rule py-2 pr-2 pl-4">
          <h2 id={titleId} className="chat-title">
            {assistantName}
          </h2>
          {entries.length > 0 && (
            <button type="button" className="icon-btn" onClick={restart} aria-label="Start a new chat" title="New chat">
              <RotateCcw className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
          )}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close chat">
            <X className="size-5" strokeWidth={1.75} aria-hidden />
          </button>
        </header>

        <div ref={log} className="flex-1 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite" aria-busy={busy}>
          <ol className="flex flex-col gap-4">
            <li className="chat-msg chat-msg-bot">
              <p className="whitespace-pre-line">{welcome}</p>
            </li>
            {entries.map((m, i) =>
              m.role === "user" ? (
                <li key={i} className="chat-msg chat-msg-user">
                  <span className="sr-only">You: </span>
                  <p className="whitespace-pre-line">{m.content}</p>
                </li>
              ) : (
                <li key={i} className="chat-msg chat-msg-bot">
                  <span className="sr-only">{assistantName}: </span>
                  {m.content ? (
                    <ReplyText text={m.content} cards={m.cards} onNavigate={onClose} />
                  ) : (
                    !m.error && (
                      <p className="chat-typing" aria-label="Writing a reply">
                        <span />
                        <span />
                        <span />
                      </p>
                    )
                  )}
                  {m.cards && m.cards.length > 0 && <Cards items={m.cards} onNavigate={onClose} />}
                  {m.error && (
                    <div className={m.content ? "mt-3" : ""}>
                      <p>{m.error}</p>
                      {whatsapp && (
                        <a href={whatsappHref(whatsapp, "Hi, I have a question about a vehicle on Cars Francistown.")} target="_blank" rel="noopener" className="btn btn-line btn-sm mt-3">
                          <MessageCircle className="size-4" strokeWidth={1.75} aria-hidden />
                          WhatsApp us
                        </a>
                      )}
                    </div>
                  )}
                </li>
              ),
            )}
          </ol>
        </div>

        <form onSubmit={send} className="border-t border-rule px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {full ? (
            <p className="flex min-h-11 items-center justify-between gap-3 text-sm text-muted">
              This chat is full.
              <button type="button" className="btn btn-line btn-sm" onClick={restart}>
                Start a new chat
              </button>
            </p>
          ) : (
            <>
              <label htmlFor={inputId} className="sr-only">
                Your message
              </label>
              <div className="flex items-end gap-2">
                <textarea
                  id={inputId}
                  ref={input}
                  rows={1}
                  maxLength={CHAT_LIMITS.userChars}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={onKey}
                  placeholder="Ask about cars, rentals or services"
                  className="chat-input"
                  enterKeyHint="send"
                />
                <button type="submit" className="btn btn-yellow chat-send" disabled={busy || !draft.trim()} aria-label="Send">
                  <ArrowUp className="size-5" strokeWidth={2} aria-hidden />
                </button>
              </div>
              {left <= 100 && <p className="mt-1 text-sm text-muted tabular-nums">{left} characters left</p>}
            </>
          )}
        </form>
      </div>
    </dialog>
  );
}
