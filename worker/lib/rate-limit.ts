// Per-visitor rate limits for public endpoints that do real work (search,
// chat). Uses the Workers Rate Limiting binding, counted per IP per location.
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";

type LimiterName = "SEARCH_LIMITER" | "CHAT_LIMITER";

export function rateLimit(name: LimiterName, message = "Too many requests. Wait a minute and try again."): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const limiter = c.env[name] as RateLimit | undefined;
    if (limiter) {
      const ip = c.req.header("cf-connecting-ip") ?? "unknown";
      const { success } = await limiter.limit({ key: `${name}:${ip}` });
      if (!success) {
        return c.json({ error: "rate_limited", message }, 429, { "retry-after": "60" });
      }
    }
    await next();
  };
}
