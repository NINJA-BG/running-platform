import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { verifyGithubOidc } from "@/lib/github-oidc";
import { isFirebaseConfigured } from "@/lib/config";
import { refreshEventStatuses, sendReminders } from "@/lib/db";

const AUDIENCE = "running-platform-cron";
// Only this repository's scheduled workflow may run the jobs.
const REPO = process.env.CRON_GITHUB_REPO || "NINJA-BG/running-platform";

async function authorized(token: string) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const a = Buffer.from(token), b = Buffer.from(secret);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  // GitHub Actions OIDC: a short-lived token signed by GitHub, no shared password needed.
  const claims = await verifyGithubOidc(token, AUDIENCE);
  return Boolean(claims && claims.repository === REPO && String(claims.workflow_ref ?? "").startsWith(`${REPO}/.github/workflows/cron.yml@`));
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
