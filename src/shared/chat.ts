// The AI chat (brief 12): limits and the stream format, shared by the Worker
// and the chat window. No Zod here: this file is in the public bundle.

export const CHAT_LIMITS = {
  /** Longest message a visitor can send. */
  userChars: 500,
  /** Visitor messages per conversation. */
  turns: 12,
  /** Messages per visitor IP in each window (brief: 20 per 10 minutes). */
  ipMessages: 20,
  ipWindowMs: 10 * 60 * 1000,
} as const;

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** A real advert the reply mentions, so the window can link it. */
export interface ChatCard {
  stock_number: string;
  title: string;
  price: string | null;
  dealer: string;
  url: string;
  whatsapp: string | null;
}

/** One event in the reply stream (server-sent events, one JSON object per `data:` line). */
export type ChatEvent =
  | { type: "text"; text: string }
  | { type: "cards"; items: ChatCard[] }
  | { type: "done" }
  /** Chat is off, busy or over a limit: show `message` and stop. */
  | { type: "error"; code: ChatErrorCode; message: string };

export type ChatErrorCode = "off" | "busy" | "rate_limited" | "too_long" | "bad_request";

/** Stock numbers in a reply, e.g. CF-00012. */
export const STOCK_IN_TEXT = /\bCF-\d{5,}\b/gi;
