// Dashboard authentication and authorisation (brief 4.1, 4.2).
//
// Identity: Cloudflare Access (email one-time PIN) sits in front of /admin/* and
// /api/admin/*. The Worker verifies the Cf-Access-Jwt-Assertion JWT on every
// request (signature, aud, iss, expiry) and reads the email. Roles come from
// the `users` table, so the Owner adds and removes staff in the dashboard and
// never has to touch Cloudflare.
//
// Local development only: when ENVIRONMENT=development AND the request is to
// localhost, DEV_AUTH_EMAIL (or the cf_dev_user cookie) stands in for Access.
import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { AppEnv, AuthUser } from "../types";
import type { Role } from "../../src/shared/constants";
import { can, type Permission } from "../../src/shared/permissions";
import { verifyAccessJwt } from "./access";
import { now } from "./db";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isDevBypassAllowed(c: Context<AppEnv>): boolean {
  if (c.env.ENVIRONMENT !== "development") return false;
  const host = new URL(c.req.url).hostname;
  return LOCAL_HOSTS.has(host);
}

/** The verified email of the person making the request, or null. */
async function identify(c: Context<AppEnv>): Promise<string | null> {
  if (isDevBypassAllowed(c)) {
    const email = getCookie(c, "cf_dev_user") || c.env.DEV_AUTH_EMAIL;
    if (email) return email.trim().toLowerCase();
  }

  const token = c.req.header("cf-access-jwt-assertion");
  if (!token) return null;
  const { ACCESS_TEAM_DOMAIN: teamDomain, ACCESS_AUD: aud } = c.env;
  if (!teamDomain || !aud) {
    console.error("Cloudflare Access is not configured: set ACCESS_TEAM_DOMAIN and ACCESS_AUD");
    return null;
  }
  try {
    const claims = await verifyAccessJwt(token, { teamDomain, aud });
    return claims?.email ?? null;
  } catch (err) {
    // The certs endpoint failed. Refuse rather than let anyone through.
    console.error("Access JWT check failed", err);
    return null;
  }
}

type UserRow = { id: number; email: string; name: string; role: Role; is_active: number; last_login_at: number | null };

async function loadUser(c: Context<AppEnv>, email: string): Promise<UserRow | null> {
  const db = c.env.DB;
  const row = await db
    .prepare("SELECT id, email, name, role, is_active, last_login_at FROM users WHERE email = ?")
    .bind(email)
    .first<UserRow>();
  if (row) return row;

  // Bootstrap: the first Owner comes from the OWNER_EMAIL env var. Only when
  // the address isn't in the table at all, so a deactivated owner stays out.
  if (c.env.OWNER_EMAIL && email === c.env.OWNER_EMAIL.trim().toLowerCase()) {
    return db
      .prepare(
        "INSERT INTO users (email, name, role, is_active, created_at) VALUES (?, '', 'owner', 1, ?) ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role, is_active, last_login_at",
      )
      .bind(email, now())
      .first<UserRow>();
  }
  return null;
}

export type Resolved =
  | { kind: "anonymous" }
  | { kind: "denied"; email: string }
  | { kind: "user"; user: AuthUser };

/** Who is this request from: nobody, a signed-in stranger (or deactivated user), or a dashboard user. */
export async function resolveUser(c: Context<AppEnv>): Promise<Resolved> {
  const email = await identify(c);
  if (!email) return { kind: "anonymous" };
  const row = await loadUser(c, email);
  if (!row || !row.is_active) return { kind: "denied", email };

  // Record last login at most once an hour to keep D1 writes low.
  const t = now();
  if (!row.last_login_at || t - row.last_login_at > 3_600_000) {
    c.executionCtx.waitUntil(c.env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").bind(t, row.id).run());
  }
  return { kind: "user", user: { id: row.id, email: row.email, name: row.name, role: row.role } };
}

export const NOT_AUTHORISED_MESSAGE = "Ask the owner to add you.";

/** Middleware for /api/admin/*: 401 if not signed in, 403 if not an active user. */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const r = await resolveUser(c);
  if (r.kind === "anonymous") return c.json({ error: "not_signed_in" }, 401);
  if (r.kind === "denied") return c.json({ error: "not_authorised", message: NOT_AUTHORISED_MESSAGE }, 403);
  c.set("user", r.user);
  await next();
};

/** Middleware: 403 unless the signed-in user's role has this permission. */
export function requirePermission(permission: Permission): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!can(c.get("user").role, permission)) {
      return c.json({ error: "forbidden", message: "Only the owner can do this." }, 403);
    }
    await next();
  };
}
