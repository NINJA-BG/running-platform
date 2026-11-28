import "server-only";
import * as webpush from "web-push";

export type PushPayload = { title: string; body?: string; url?: string; tag?: string; vibrate?: number[] };

export function pushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

let ready = false;
function init() {
  if (ready) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || `mailto:${process.env.PUSH_CONTACT_EMAIL || "admin@example.com"}`,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  ready = true;
}

// Returns "gone" when the subscription no longer exists and should be deleted.
export async function sendPush(sub: { endpoint: string; p256dh: string; auth: string }, payload: PushPayload): Promise<"ok" | "gone" | "error"> {
  init();
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: "high" });
    return "ok";
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    return code === 404 || code === 410 ? "gone" : "error";
  }
}

export const VIBRATE: Record<string, number[]> = {
  goal: [200, 100, 200, 100, 400],
  default: [200, 100, 200],
};

// 22:00–06:00 Bangkok. Appointment reminders still go out (people run early).
export function inQuietHours(now = new Date()) {
  const h = (now.getUTCHours() + 7) % 24;
  return h >= 22 || h < 6;
}
