import { isSupabaseConfigured } from "@/lib/config";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; // block spreadsheet formula injection
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(_: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  const { eventId } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const { data: staff } = await supabase.rpc("is_event_staff", { p_event: eventId });
  const { data: admin } = await supabase.rpc("is_admin");
  if (!staff && !admin) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const { data: ev } = await supabase.from("events").select("code").eq("id", eventId).maybeSingle();
  const { data: regs } = await supabase.from("registrations").select("reg_no,status,bib_name,created_at,user_id,event_distances(label),race_results(status,distance_m,elapsed_seconds,avg_pace_s,completed,flags)").eq("event_id", eventId).order("reg_no");
  const ids = [...new Set((regs ?? []).map((r) => r.user_id))];
  const { data: profs } = ids.length ? await supabase.from("user_profiles").select("user_id,display_name,gender,birth_date").in("user_id", ids) : { data: [] };
  const p = new Map((profs ?? []).map((x) => [x.user_id, x]));
  const header = ["reg_no", "name", "gender", "birth_date", "distance", "bib_name", "registration_status", "registered_at", "result_status", "result_distance_km", "result_seconds", "avg_pace_s_per_km", "completed", "flags"];
  const lines = [header.join(",")];
  for (const r of regs ?? []) {
    const rr = (Array.isArray(r.race_results) ? r.race_results[0] : r.race_results) as { status: string; distance_m: number; elapsed_seconds: number | null; avg_pace_s: number | null; completed: boolean; flags: string[] } | null;
    const pr = p.get(r.user_id);
    lines.push([r.reg_no, pr?.display_name, pr?.gender, pr?.birth_date, (r.event_distances as unknown as { label: string })?.label, r.bib_name, r.status, r.created_at, rr?.status, rr ? (Number(rr.distance_m) / 1000).toFixed(3) : "", rr?.elapsed_seconds, rr?.avg_pace_s, rr?.completed, rr?.flags?.join("|")].map(cell).join(","));
  }
  return new NextResponse("﻿" + lines.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${ev?.code ?? "event"}-participants.csv"` } });
}
