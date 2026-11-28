import { NextResponse } from "next/server";
import { isFirebaseConfigured } from "@/lib/config";
import { apiActor } from "@/lib/auth";
import { calendarFeed, myRegistrations } from "@/lib/db";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export async function GET() {
  if (!isFirebaseConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  const actor = await apiActor();
  if (!actor) return NextResponse.redirect(new URL("/login?next=/app/calendar", process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"));
  const [{ appts, groups }, regs] = await Promise.all([calendarFeed(actor.id), myRegistrations(actor.id)]);
  const ev: string[] = [];
  const add = (uid: string, title: string, start: string, end: string, loc?: string | null) =>
    ev.push(["BEGIN:VEVENT", `UID:${uid}@running-platform`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(title)}`, loc ? `LOCATION:${esc(loc)}` : "", "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, "END:VALARM", "END:VEVENT"].filter(Boolean).join("\r\n"));
  const plus1h = (iso: string) => new Date(Date.parse(iso) + 3600e3).toISOString();
  for (const a of appts) add(`appt-${a.id}`, a.title, a.start_at, plus1h(a.start_at), a.location);
  for (const g of groups) add(`group-${g.id}`, `วิ่งกลุ่ม: ${g.name}`, g.start_at, plus1h(g.start_at), g.meeting_point);
  for (const r of regs.filter((x) => x.status === "registered")) add(`event-${r.event.id}`, r.event.name, r.event.start_at, r.event.end_at, r.event.location_name);
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Running Platform//TH", "CALSCALE:GREGORIAN", "X-WR-CALNAME:นัดวิ่ง", ...ev, "END:VCALENDAR"].join("\r\n");
  return new NextResponse(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="running.ics"' } });
}
