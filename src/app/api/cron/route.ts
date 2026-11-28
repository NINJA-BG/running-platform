import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { isFirebaseConfigured } from "@/lib/config";
import { refreshEventStatuses, sendReminders } from "@/lib/db";

const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";
const AUDIENCE = "running-platform-cron";
const jwks = createRemoteJWKSet(new URL(`${GITHUB_ISSUER}/.well-known/jwks`));
// Only this repository's scheduled workflow may run the jobs.
const REPO = process.env.CRON_GITHUB_REPO || "NINJA-BG/running-platform";

async function authorized(token: string) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const a = Buffer.from(token), b = Buffer.from(secret);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  // GitHub Actions OIDC: a short-lived token signed by GitHub, no shared password needed.
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: GITHUB_ISSUER, audience: AUDIENCE });
    return payload.repository === REPO && String(payload.workflow_ref ?? "").startsWith(`${REPO}/.github/workflows/cron.yml@`);
  } catch {
    return false;
  }
}

// Called every 5–10 minutes by .github/workflows/cron.yml
async function run(req: NextRequest) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token || !(await authorized(token))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!isFirebaseConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  const statuses = await refreshEventStatuses();
  const reminders = await sendReminders();
  return NextResponse.json({ ok: true, statuses, reminders, at: new Date().toISOString() });
}

export const GET = run;
export const POST = run;
