// Request validation with Zod. Bodies must be JSON: together with the csrf()
// middleware this means a form on another site can't post to the dashboard API.
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";

function fail(status: 400 | 415, body: Record<string, unknown>): never {
  throw new HTTPException(status, { res: Response.json(body, { status }) });
}

export async function parseBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    fail(415, { error: "unsupported_media_type", message: "Send JSON." });
  }
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    fail(400, { error: "invalid_json", message: "The request body isn't valid JSON." });
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_";
      fields[key] ??= issue.message;
    }
    fail(400, { error: "invalid", message: Object.values(fields)[0] ?? "Check the form.", fields });
  }
  return parsed.data;
}

/** A positive integer route parameter, or 404. */
export function idParam(c: Context, name = "id"): number {
  const v = Number(c.req.param(name));
  if (!Number.isSafeInteger(v) || v <= 0) throw new HTTPException(404, { res: Response.json({ error: "not_found" }, { status: 404 }) });
  return v;
}
