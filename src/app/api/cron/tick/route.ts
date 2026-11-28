import { NextResponse } from "next/server";
import { isFirebaseConfigured } from "@/lib/config";
import { tick } from "@/lib/db";

// Public, safe-to-call heartbeat for an external pinger (e.g. cron-job.org every minute).
// It only runs jobs that are due anyway, at most once a minute (Firestore lease), and returns no data.
export const dynamic = "force-dynamic";
export async function GET() {
  if (!isFirebaseConfigured()) return NextResponse.json({ ok: false }, { status: 503 });
  const r = await tick();
  return NextResponse.json({ ok: true, ran: r.ran }, { headers: { "cache-control": "no-store" } });
}
export const POST = GET;
