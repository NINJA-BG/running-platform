import "server-only";
import { after } from "next/server";
import { isFirebaseConfigured } from "@/lib/config";
import { tick } from "@/lib/db";

// Piggy-back the scheduled jobs on ordinary page views: after the response is sent, run them
// if nobody has in the last minute. Keeps reminders on time even when the external pinger is slow.
export function kickScheduler() {
  if (!isFirebaseConfigured()) return;
  after(() => tick().catch((e) => console.error("scheduler tick failed", e)));
}
