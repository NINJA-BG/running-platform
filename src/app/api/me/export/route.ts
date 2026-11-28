import { isSupabaseConfigured } from "@/lib/config";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// PDPA: the signed-in runner downloads everything stored about them (read through RLS).
export async function GET() {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const id = auth.user.id;
  const [user, profile, prefs, consents, regs, sessions, results, photos, follows, followers, appts, invites, groups, notifs, ach] = await Promise.all([
    supabase.from("users").select("*").eq("id", id).maybeSingle(),
    supabase.from("user_profiles").select("*").eq("user_id", id).maybeSingle(),
    supabase.from("notification_prefs").select("*").eq("user_id", id).maybeSingle(),
    supabase.from("consents").select("*").eq("user_id", id),
    supabase.from("registrations").select("*").eq("user_id", id),
    supabase.from("running_sessions").select("id,registration_id,group_id,status,started_at,finished_at,distance_m,moving_seconds,valid_points,total_points,flags").eq("user_id", id),
    supabase.from("race_results").select("*").eq("user_id", id),
    supabase.from("run_photos").select("*").eq("user_id", id),
    supabase.from("follows").select("*").eq("follower_id", id),
    supabase.from("follows").select("*").eq("followee_id", id),
    supabase.from("run_appointments").select("*").eq("owner_id", id),
    supabase.from("appointment_invites").select("*").eq("user_id", id),
    supabase.from("group_run_members").select("*, group_runs(name,start_at)").eq("user_id", id),
    supabase.from("notifications").select("*").eq("user_id", id),
    supabase.from("user_achievements").select("*, achievements(name)").eq("user_id", id),
  ]);
  const sessionIds = (sessions.data ?? []).map((s) => s.id);
  const gps = sessionIds.length ? await supabase.from("gps_tracks").select("session_id,client_seq,segment,recorded_at,accuracy_m,is_valid,reject_reason").in("session_id", sessionIds).limit(100000) : { data: [] };
  const body = {
    exported_at: new Date().toISOString(),
    account: user.data, profile: profile.data, notification_prefs: prefs.data, consents: consents.data,
    registrations: regs.data, running_sessions: sessions.data, gps_points_meta: gps.data, race_results: results.data,
    run_photos: photos.data, following: follows.data, followers: followers.data, appointments: appts.data,
    appointment_invites: invites.data, groups: groups.data, notifications: notifs.data, achievements: ach.data,
  };
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="my-running-data-${new Date().toISOString().slice(0, 10)}.json"` },
  });
}
