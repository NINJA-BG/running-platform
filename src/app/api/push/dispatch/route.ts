import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inQuietHours, pushConfigured, sendPush, VIBRATE } from "@/lib/push";

// Sends web push for notifications that have not been pushed yet.
// Call it from a Supabase Database Webhook on notifications INSERT and/or a cron every minute,
// with header "x-dispatch-secret: <PUSH_DISPATCH_SECRET>".
export async function POST(request: NextRequest) {
  const secret = process.env.PUSH_DISPATCH_SECRET;
  if (!secret || request.headers.get("x-dispatch-secret") !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin || !pushConfigured()) {
    return NextResponse.json({ error: "push not configured: set SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY" }, { status: 503 });
  }

  const since = new Date(Date.now() - 6 * 3600e3).toISOString();
  const { data: pending, error } = await admin
    .from("notifications")
    .select("id,user_id,type,title,body,link,created_at")
    .is("pushed_at", null)
    .gte("created_at", since)
    .order("created_at")
    .limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!pending?.length) return NextResponse.json({ sent: 0 });

  const users = [...new Set(pending.map((n) => n.user_id))];
  const [{ data: subs }, { data: prefs }] = await Promise.all([
    admin.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth").in("user_id", users),
    admin.from("notification_prefs").select("user_id,vibrate,quiet_hours").in("user_id", users),
  ]);
  const prefOf = new Map((prefs ?? []).map((p) => [p.user_id, p]));
  const quiet = inQuietHours();
  let sent = 0;
  const done: string[] = [];
  const gone: string[] = [];

  for (const n of pending) {
    const pref = prefOf.get(n.user_id);
    // Hold non-urgent pushes during quiet hours; they go out on the first run after 06:00.
    if (quiet && (pref?.quiet_hours ?? true) && n.type !== "appointment") continue;
    const targets = (subs ?? []).filter((s) => s.user_id === n.user_id);
    for (const s of targets) {
      const r = await sendPush(s, {
        title: n.title,
        body: n.body ?? "",
        url: n.link ?? "/app/notifications",
        tag: `${n.type}-${n.id}`,
        vibrate: pref?.vibrate === false ? [] : VIBRATE[n.type] ?? VIBRATE.default,
      });
      if (r === "ok") sent++;
      if (r === "gone") gone.push(s.id);
    }
    done.push(n.id);
  }
  if (done.length) await admin.from("notifications").update({ pushed_at: new Date().toISOString() }).in("id", done);
  if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
  return NextResponse.json({ sent, processed: done.length, removed_subscriptions: gone.length });
}
