// Cloudflare Access JWT verification (brief 4.1).
//
// Access puts a signed JWT in the Cf-Access-Jwt-Assertion header of every
// request it lets through. We check, in this order:
//   1. the header names RS256 and a key id we can find in the team's JWKS
//      (https://<team>.cloudflareaccess.com/cdn-cgi/access/certs),
//   2. the RSA signature over "<header>.<payload>",
//   3. iss is the team domain, aud contains our application's AUD tag,
//      exp is in the future and nbf is not, allowing 60 s of clock skew,
//   4. there is an email claim (service tokens have none and are refused).
// Anything else returns null. No third-party JWT library: WebCrypto does it.

const JWKS_TTL_MS = 60 * 60 * 1000; // keep keys an hour
const JWKS_MIN_REFETCH_MS = 60 * 1000; // an unknown kid triggers at most one refetch a minute
const CLOCK_SKEW_S = 60;

export type AccessClaims = { email: string; sub?: string; exp: number; iss: string };

type Fetcher = (url: string) => Promise<Response>;

type KeyCache = { origin: string; fetchedAt: number; keys: Map<string, CryptoKey> };
let keyCache: KeyCache | null = null;

/** For tests: forget cached keys. */
export function resetAccessKeyCache() {
  keyCache = null;
}

/** "yourteam.cloudflareaccess.com", "https://yourteam.cloudflareaccess.com/" -> "https://yourteam.cloudflareaccess.com" */
export function teamOrigin(teamDomain: string): string {
  const host = teamDomain.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  return `https://${host}`;
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJson(part: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function loadKeys(origin: string, fetcher: Fetcher, nowMs: number): Promise<KeyCache> {
  const res = await fetcher(`${origin}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs request failed: ${res.status}`);
  const body = (await res.json()) as { keys?: (JsonWebKey & { kid?: string })[] };
  const keys = new Map<string, CryptoKey>();
  for (const jwk of body.keys ?? []) {
    if (!jwk.kid || jwk.kty !== "RSA") continue;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    keys.set(jwk.kid, key);
  }
  return { origin, fetchedAt: nowMs, keys };
}

async function keyFor(origin: string, kid: string, fetcher: Fetcher, nowMs: number): Promise<CryptoKey | null> {
  const fresh = keyCache && keyCache.origin === origin && nowMs - keyCache.fetchedAt < JWKS_TTL_MS;
  if (fresh && keyCache!.keys.has(kid)) return keyCache!.keys.get(kid)!;
  // Unknown kid: Access may have rotated its keys. Refetch, but not more than once a minute.
  if (fresh && nowMs - keyCache!.fetchedAt < JWKS_MIN_REFETCH_MS) return null;
  keyCache = await loadKeys(origin, fetcher, nowMs);
  return keyCache.keys.get(kid) ?? null;
}

export async function verifyAccessJwt(
  token: string,
  opts: { teamDomain: string; aud: string; nowMs?: number; fetcher?: Fetcher },
): Promise<AccessClaims | null> {
  const nowMs = opts.nowMs ?? Date.now();
  const fetcher = opts.fetcher ?? ((url: string) => fetch(url));
  const origin = teamOrigin(opts.teamDomain);

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  const header = decodeJson(h);
  if (!header || header.alg !== "RS256" || typeof header.kid !== "string") return null;

  const key = await keyFor(origin, header.kid, fetcher, nowMs);
  if (!key) return null;

  let sig: Uint8Array<ArrayBuffer>;
  try {
    sig = b64urlToBytes(s);
  } catch {
    return null;
  }
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;

  const claims = decodeJson(p);
  if (!claims) return null;
  const nowS = Math.floor(nowMs / 1000);
  if (claims.iss !== origin) return null;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(opts.aud)) return null;
  if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_S < nowS) return null;
  if (typeof claims.nbf === "number" && claims.nbf - CLOCK_SKEW_S > nowS) return null;
  if (typeof claims.email !== "string" || !claims.email.includes("@")) return null;

  return {
    email: claims.email.toLowerCase(),
    sub: typeof claims.sub === "string" ? claims.sub : undefined,
    exp: claims.exp,
    iss: claims.iss,
  };
}
