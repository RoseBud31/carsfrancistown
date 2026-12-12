import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetAccessKeyCache, teamOrigin, verifyAccessJwt } from "./access";

const TEAM = "carsfrancistown.cloudflareaccess.com";
const ISS = `https://${TEAM}`;
const AUD = "aud-tag-123";
const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
const nowS = Math.floor(NOW / 1000);

let keys: CryptoKeyPair;
let otherKeys: CryptoKeyPair;
let jwks: { keys: JsonWebKey[] };
let fetches = 0;
const fetcher = async (url: string) => {
  fetches++;
  expect(url).toBe(`${ISS}/cdn-cgi/access/certs`);
  return Response.json(jwks);
};

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

async function sign(payload: Record<string, unknown>, opts: { kid?: string; alg?: string; key?: CryptoKey } = {}) {
  const head = enc({ alg: opts.alg ?? "RS256", kid: opts.kid ?? "k1", typ: "JWT" });
  const body = enc(payload);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", opts.key ?? keys.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

const good = () => ({ iss: ISS, aud: [AUD], email: "Owner@Example.com", sub: "u1", iat: nowS - 10, nbf: nowS - 10, exp: nowS + 3600 });
const verify = (token: string) => verifyAccessJwt(token, { teamDomain: TEAM, aud: AUD, nowMs: NOW, fetcher });

beforeAll(async () => {
  const gen = () =>
    crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    ) as Promise<CryptoKeyPair>;
  keys = await gen();
  otherKeys = await gen();
});

beforeEach(async () => {
  resetAccessKeyCache();
  fetches = 0;
  const pub = (await crypto.subtle.exportKey("jwk", keys.publicKey)) as JsonWebKey;
  jwks = { keys: [{ ...pub, kid: "k1", alg: "RS256", use: "sig" } as JsonWebKey] };
});

describe("verifyAccessJwt", () => {
  it("accepts a valid token and lower-cases the email", async () => {
    const claims = await verify(await sign(good()));
    expect(claims?.email).toBe("owner@example.com");
  });

  it("accepts aud as a plain string", async () => {
    expect(await verify(await sign({ ...good(), aud: AUD }))).not.toBeNull();
  });

  it("rejects another application's aud", async () => {
    expect(await verify(await sign({ ...good(), aud: ["someone-else"] }))).toBeNull();
  });

  it("rejects another team's issuer", async () => {
    expect(await verify(await sign({ ...good(), iss: "https://evil.cloudflareaccess.com" }))).toBeNull();
  });

  it("rejects an expired token, allowing a minute of clock skew", async () => {
    expect(await verify(await sign({ ...good(), exp: nowS - 30 }))).not.toBeNull();
    expect(await verify(await sign({ ...good(), exp: nowS - 120 }))).toBeNull();
  });

  it("rejects a token that isn't valid yet", async () => {
    expect(await verify(await sign({ ...good(), nbf: nowS + 600 }))).toBeNull();
  });

  it("rejects a token signed by a different key", async () => {
    expect(await verify(await sign(good(), { key: otherKeys.privateKey }))).toBeNull();
  });

  it("rejects a payload edited after signing", async () => {
    const [h, , s] = (await sign(good())).split(".");
    const forged = `${h}.${enc({ ...good(), email: "attacker@example.com" })}.${s}`;
    expect(await verify(forged)).toBeNull();
  });

  it("rejects alg none and HS256", async () => {
    const body = enc(good());
    expect(await verify(`${enc({ alg: "none", kid: "k1" })}.${body}.`)).toBeNull();
    expect(await verify(`${enc({ alg: "HS256", kid: "k1" })}.${body}.abc`)).toBeNull();
  });

  it("rejects a token without an email (service tokens)", async () => {
    const { email: _email, ...noEmail } = good();
    expect(await verify(await sign(noEmail))).toBeNull();
  });

  it("rejects garbage", async () => {
    expect(await verify("not-a-jwt")).toBeNull();
    expect(await verify("a.b.c")).toBeNull();
  });

  it("caches the keys and refetches once for an unknown kid", async () => {
    await verify(await sign(good()));
    await verify(await sign(good()));
    expect(fetches).toBe(1);
    // An unknown kid right away doesn't hammer the certs endpoint.
    expect(await verify(await sign(good(), { kid: "k2" }))).toBeNull();
    expect(fetches).toBe(1);
  });

  it("picks up a rotated key after the refetch window", async () => {
    await verify(await sign(good()));
    const pub2 = (await crypto.subtle.exportKey("jwk", otherKeys.publicKey)) as JsonWebKey;
    jwks = { keys: [...jwks.keys, { ...pub2, kid: "k2", alg: "RS256" } as JsonWebKey] };
    const later = NOW + 2 * 60 * 1000;
    const token = await sign({ ...good(), exp: nowS + 7200 }, { kid: "k2", key: otherKeys.privateKey });
    const claims = await verifyAccessJwt(token, { teamDomain: TEAM, aud: AUD, nowMs: later, fetcher });
    expect(claims?.email).toBe("owner@example.com");
    expect(fetches).toBe(2);
  });
});

describe("teamOrigin", () => {
  it("normalises the team domain", () => {
    expect(teamOrigin("x.cloudflareaccess.com")).toBe("https://x.cloudflareaccess.com");
    expect(teamOrigin(" https://x.cloudflareaccess.com/ ")).toBe("https://x.cloudflareaccess.com");
  });
});
