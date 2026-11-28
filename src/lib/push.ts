import "server-only";
import { messaging } from "@/lib/firebase/admin";
import { config, hasServiceAccount } from "@/lib/config";

export type PushPayload = { title: string; body?: string; url?: string; tag?: string; vibrate?: number[] };

export function pushConfigured() {
  return hasServiceAccount() && Boolean(config.vapidKey);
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

// Data-only web push through FCM; public/sw.js shows it (so vibration and the link stay under our control).
// Returns the tokens that no longer exist so the caller can delete them.
export async function sendPush(tokens: string[], payload: PushPayload): Promise<{ sent: number; dead: string[] }> {
  if (!tokens.length || !hasServiceAccount()) return { sent: 0, dead: [] };
  const data: Record<string, string> = {
    title: payload.title,
    body: payload.body ?? "",
    url: payload.url ?? "/app/notifications",
    tag: payload.tag ?? "",
    vibrate: JSON.stringify(payload.vibrate ?? []),
  };
  const res = await messaging().sendEachForMulticast({
    tokens,
    data,
    webpush: { headers: { Urgency: "high", TTL: "3600" } },
  });
  const dead: string[] = [];
  res.responses.forEach((r, i) => {
    const code = r.error?.code ?? "";
    if (code.includes("registration-token-not-registered") || code.includes("invalid-registration-token") || code.includes("invalid-argument")) dead.push(tokens[i]);
  });
  return { sent: res.successCount, dead };
}
