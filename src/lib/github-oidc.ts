import "server-only";
import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

const ISSUER = "https://token.actions.githubusercontent.com";
let keys: { at: number; byKid: Map<string, JsonWebKey> } | null = null;

async function jwk(kid: string): Promise<JsonWebKey | null> {
  if (!keys || Date.now() - keys.at > 3600e3 || !keys.byKid.has(kid)) {
    const res = await fetch(`${ISSUER}/.well-known/jwks`, { cache: "no-store" });
    if (!res.ok) return null;
    const j = (await res.json()) as { keys: (JsonWebKey & { kid: string })[] };
    keys = { at: Date.now(), byKid: new Map(j.keys.map((k) => [k.kid, k])) };
  }
  return keys.byKid.get(kid) ?? null;
}

const b64 = (s: string) => Buffer.from(s, "base64url");

// Verifies a GitHub Actions OIDC token (RS256) and returns its claims, or null.
export async function verifyGithubOidc(token: string, audience: string): Promise<Record<string, unknown> | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(b64(parts[0]).toString("utf8")) as { alg?: string; kid?: string };
    if (header.alg !== "RS256" || !header.kid) return null;
    const key = await jwk(header.kid);
    if (!key) return null;
    const ok = verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key, format: "jwk" }), b64(parts[2]));
    if (!ok) return null;
    const claims = JSON.parse(b64(parts[1]).toString("utf8")) as Record<string, unknown>;
    const now = Math.floor(Date.now() / 1000);
    const aud = claims.aud;
    if (claims.iss !== ISSUER) return null;
    if (!(aud === audience || (Array.isArray(aud) && aud.includes(audience)))) return null;
    if (typeof claims.exp !== "number" || claims.exp < now - 30) return null;
    if (typeof claims.nbf === "number" && claims.nbf > now + 30) return null;
    return claims;
  } catch {
    return null;
  }
}
