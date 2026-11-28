import { isSupabaseConfigured } from "@/lib/config";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export async function GET() {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.redirect(new URL("/login?next=/app/calendar", process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"));
  const id = auth.user.id;
  const since = new Date(Date.now() - 30 * 86400e3).toISOString();
  const [{ data: own }, { data: inv }, { data: groups }, { data: regs }] = await Promise.all([
    supabase.from("run_appointments").select("id,title,start_at,location").eq("owner_id", id).gte("start_at", since),
    supabase.from("appointment_invites").select("status,run_appointments(id,title,start_at,location)").eq("user_id", id).neq("status", "declined"),
    supabase.from("group_run_members").select("group_runs(id,name,start_at,meeting_point)").eq("user_id", id),
    supabase.from("registrations").select("id,events(id,name,start_at,end_at,location_name)").eq("user_id", id).eq("status", "registered"),
  ]);
  const ev: string[] = [];
  const add = (uid: string, title: string, start: string, end: string, loc?: string | null) =>
    ev.push(["BEGIN:VEVENT", `UID:${uid}@running-platform`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(title)}`, loc ? `LOCATION:${esc(loc)}` : "", "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, "END:VALARM", "END:VEVENT"].filter(Boolean).join("\r\n"));
  const plus1h = (iso: string) => new Date(Date.parse(iso) + 3600e3).toISOString();
  for (const a of own ?? []) add(`appt-${a.id}`, a.title, a.start_at, plus1h(a.start_at), a.location);
  for (const i of (inv ?? []) as unknown as { run_appointments: { id: string; title: string; start_at: string; location: string | null } }[]) add(`appt-${i.run_appointments.id}`, i.run_appointments.title, i.run_appointments.start_at, plus1h(i.run_appointments.start_at), i.run_appointments.location);
  for (const g of (groups ?? []) as unknown as { group_runs: { id: string; name: string; start_at: string; meeting_point: string | null } }[]) add(`group-${g.group_runs.id}`, `วิ่งกลุ่ม: ${g.group_runs.name}`, g.group_runs.start_at, plus1h(g.group_runs.start_at), g.group_runs.meeting_point);
  for (const r of (regs ?? []) as unknown as { events: { id: string; name: string; start_at: string; end_at: string; location_name: string | null } }[]) add(`event-${r.events.id}`, r.events.name, r.events.start_at, r.events.end_at, r.events.location_name);
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Running Platform//TH", "CALSCALE:GREGORIAN", "X-WR-CALNAME:นัดวิ่ง", ...ev, "END:VCALENDAR"].join("\r\n");
  return new NextResponse(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="running.ics"' } });
}
