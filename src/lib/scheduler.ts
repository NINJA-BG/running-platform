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

// Backup for the Strava webhook: when a connected runner opens the app, pull new activities
// if we haven't checked in the last 20 minutes.
export function kickStrava(actor: { id: string; role: "runner" | "admin" }) {
  if (!process.env.STRAVA_CLIENT_ID || !process.env.STRAVA_CLIENT_SECRET) return;
  after(async () => {
    try {
      const { getLink, syncUser } = await import("@/lib/strava");
      const link = await getLink(actor.id);
      if (!link || (link.last_sync_at && Date.now() - Date.parse(link.last_sync_at) < 20 * 60e3)) return;
      await syncUser(actor);
    } catch (e) {
      console.error("strava auto sync", e);
    }
  });
}
