import { afterEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";

vi.mock("server-only", () => ({}));
import { verifyGithubOidc } from "@/lib/github-oidc";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(claims: object, kid = "k1") {
  const head = enc({ alg: "RS256", kid });
  const body = enc(claims);
  const sig = sign("RSA-SHA256", Buffer.from(`${head}.${body}`), privateKey).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const now = Math.floor(Date.now() / 1000);
const good = { iss: "https://token.actions.githubusercontent.com", aud: "running-platform-cron", exp: now + 300, repository: "NINJA-BG/running-platform" };

describe("GitHub OIDC verification", () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ keys: [jwk] }))));
  afterEach(() => vi.clearAllMocks());

  it("accepts a valid token", async () => expect((await verifyGithubOidc(token(good), "running-platform-cron"))?.repository).toBe("NINJA-BG/running-platform"));
  it("rejects wrong audience", async () => expect(await verifyGithubOidc(token({ ...good, aud: "x" }), "running-platform-cron")).toBeNull());
  it("rejects expired", async () => expect(await verifyGithubOidc(token({ ...good, exp: now - 600 }), "running-platform-cron")).toBeNull());
  it("rejects wrong issuer", async () => expect(await verifyGithubOidc(token({ ...good, iss: "https://evil" }), "running-platform-cron")).toBeNull());
  it("rejects tampered payload", async () => {
    const [h, , s] = token(good).split(".");
    expect(await verifyGithubOidc(`${h}.${enc({ ...good, repository: "evil/repo" })}.${s}`, "running-platform-cron")).toBeNull();
  });
});
