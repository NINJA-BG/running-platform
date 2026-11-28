import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { isFirebaseConfigured } from "@/lib/config";
import { refreshEventStatuses, sendReminders } from "@/lib/db";

// Called every 5–10 minutes by a scheduler (GitHub Actions, Vercel Cron, cron-job.org…)
// with header "Authorization: Bearer <CRON_SECRET>".
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET_NOT_SET" }, { status: 503 });
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(got), b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!isFirebaseConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  const statuses = await refreshEventStatuses();
  const reminders = await sendReminders();
  return NextResponse.json({ ok: true, statuses, reminders, at: new Date().toISOString() });
}

export const GET = run;
export const POST = run;
