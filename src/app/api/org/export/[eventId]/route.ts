import { NextResponse, type NextRequest } from "next/server";
import { withActor } from "@/lib/api";
import { eventRegistrations, fail, getEvent, isEventStaff } from "@/lib/db";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; // block spreadsheet formula injection
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(_: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  return withActor(async (actor) => {
    const ev = await getEvent(eventId);
    if (!ev || !(await isEventStaff(actor, ev))) fail("FORBIDDEN");
    const regs = await eventRegistrations(eventId);
    const header = ["reg_no", "name", "gender", "birth_date", "distance", "bib_name", "registration_status", "registered_at", "result_status", "result_distance_km", "result_seconds", "avg_pace_s_per_km", "completed", "flags"];
    const lines = [header.join(",")];
    for (const r of regs) {
      const rr = r.result, pr = r.profile;
      const label = ev!.distances.find((d) => d.id === r.distance_id)?.label;
      lines.push([r.reg_no, pr?.display_name, pr?.gender, pr?.birth_date, label, r.bib_name, r.status, r.created_at, rr?.status, rr ? (rr.distance_m / 1000).toFixed(3) : "", rr?.elapsed_seconds, rr?.avg_pace_s, rr?.completed, rr?.flags?.join("|")].map(cell).join(","));
    }
    return new NextResponse("\ufeff" + lines.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${ev!.code}-participants.csv"` } });
  });
}
