// A small client for an OpenAI-compatible Chat Completions API (Groq or
// OpenAI, set by AI_BASE_URL / AI_MODEL / AI_API_KEY). Streams the reply and
// collects any tool calls, so text reaches the visitor as it is written.

export type AiMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ToolSpec {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export type StreamPart = { kind: "text"; text: string } | { kind: "tools"; calls: ToolCall[] };

export class AiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

interface Delta {
  content?: string | null;
  tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
}

/** Reads a server-sent-events body and yields each `data:` payload. */
async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
  const last = buf.trim();
  if (last.startsWith("data:")) yield last.slice(5).trim();
}

export interface CompletionOptions {
  messages: AiMessage[];
  tools?: ToolSpec[];
  maxTokens: number;
  signal?: AbortSignal;
}

/**
 * One streamed completion. Yields text as it arrives and, at the end, the
 * tool calls the model asked for (if any).
 */
export async function* streamCompletion(env: Pick<Env, "AI_BASE_URL" | "AI_MODEL" | "AI_API_KEY">, opts: CompletionOptions): AsyncGenerator<StreamPart> {
  const res = await fetch(`${env.AI_BASE_URL.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.AI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: env.AI_MODEL,
      messages: opts.messages,
      ...(opts.tools?.length ? { tools: opts.tools, tool_choice: "auto" } : {}),
      max_tokens: opts.maxTokens,
      temperature: 0.3,
      stream: true,
    }),
    signal: opts.signal,
  });
  if (!res.ok || !res.body) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new AiError(`AI provider returned ${res.status}: ${detail}`, res.status);
  }

  const calls: ToolCall[] = [];
  for await (const data of sseData(res.body)) {
    if (data === "[DONE]") break;
    let chunk: { choices?: { delta?: Delta }[]; error?: { message?: string } };
    try {
      chunk = JSON.parse(data);
    } catch {
      continue;
    }
    if (chunk.error) throw new AiError(`AI provider error: ${chunk.error.message ?? "unknown"}`);
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;
    if (delta.content) yield { kind: "text", text: delta.content };
    for (const t of delta.tool_calls ?? []) {
      const call = (calls[t.index] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
      if (t.id) call.id = t.id;
      if (t.function?.name) call.function.name += t.function.name;
      if (t.function?.arguments) call.function.arguments += t.function.arguments;
    }
  }
  const done = calls.filter(Boolean).map((c, i) => ({ ...c, id: c.id || `call_${i}` }));
  if (done.length) yield { kind: "tools", calls: done };
}
