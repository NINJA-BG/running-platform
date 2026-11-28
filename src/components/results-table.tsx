import { getActor } from "@/lib/auth";
import { getEvent, getMany, getSession, profileMap, sessionRouteFor, C, type RaceResult, type Registration, type WithId } from "@/lib/db";
import { verifyResult } from "@/app/actions/org";
import { RouteSvg } from "@/components/route-map";
import { Badge } from "@/components/ui";
import { FLAG_TH, RESULT_STATUS_TH } from "@/components/status";
import { duration, km, pace } from "@/lib/format";

export type ResultRow = {
  id: string; status: string; flags: string[]; distance_m: number; elapsed_seconds: number | null; avg_pace_s: number | null; completed: boolean; best_session_id: string | null; reject_reason: string | null;
  registrations: { reg_no: string; event_distances: { label: string } | null } | null;
  user_profiles?: { display_name: string } | null;
  events?: { name: string } | null;
};

export async function ResultsTable({ rows, back, names }: { rows: ResultRow[]; back: string; names: Record<string, string> }) {
  const actor = await getActor();
  const routes = await Promise.all(rows.map(async (r) => {
    const s = r.best_session_id ? await getSession(r.best_session_id) : null;
    const path = s ? await sessionRouteFor(actor, s) : null;
    return path ? path.map((p) => [p.lng, p.lat] as [number, number]) : null;
  }));
  return (
    <div className="overflow-x-auto">
      <div className="flex min-w-[760px] flex-col">
        <div className="grid grid-cols-[1.4fr_.7fr_.7fr_.6fr_1.4fr_2fr] gap-3 px-5 py-2.5 text-xs text-slate-muted">
          <span>นักวิ่ง</span><span>ระยะ</span><span>เวลา</span><span>เพซ</span><span>สถานะ / เหตุที่ติดธง</span><span className="text-right">ตัดสิน</span>
        </div>
        {rows.map((r, i) => (
          <details key={r.id} className="group border-t border-[#eef1f6]">
            <summary className="grid cursor-pointer list-none grid-cols-[1.4fr_.7fr_.7fr_.6fr_1.4fr_2fr] items-center gap-3 px-5 py-3 text-sm">
              <span className="flex flex-col"><span className="font-medium">{names[r.id] ?? "-"}</span><span className="text-xs text-slate-muted">{r.registrations?.reg_no} · {r.registrations?.event_distances?.label}{r.events ? ` · ${r.events.name}` : ""}</span></span>
              <span>{km(r.distance_m)} กม.</span>
              <span>{duration(r.elapsed_seconds)}</span>
              <span>{pace(r.avg_pace_s)}</span>
              <span className="flex flex-wrap gap-1">
                <Badge tone={r.status === "verified" ? "ok" : r.status === "rejected" ? "bad" : "warn"}>{RESULT_STATUS_TH[r.status]}</Badge>
                {r.flags.map((f) => <Badge key={f} tone="warn">{FLAG_TH[f] ?? f}</Badge>)}
              </span>
              <span className="flex flex-wrap justify-end gap-1.5">
                <span className="rounded-lg border border-[#cbd3e1] px-3 py-1.5 text-[13px] group-open:bg-bg-light">ดูเส้นทาง</span>
              </span>
            </summary>
            <div className="flex flex-wrap items-start gap-5 px-5 pb-4">
              <div className="w-72">{routes[i] ? <RouteSvg lines={[{ coords: routes[i]!, color: "#2550d9" }]} height={150} dark={false} /> : <p className="text-sm text-slate-muted">ไม่มีเส้นทาง</p>}</div>
              <div className="flex flex-1 flex-col gap-2">
                {r.reject_reason && <p className="text-sm text-bad">เหตุผลที่ไม่ผ่าน: {r.reject_reason}</p>}
                <div className="flex flex-wrap gap-2">
                  {r.status !== "verified" && (
                    <form action={verifyResult}>
                      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="verified" /><input type="hidden" name="back" value={back} />
                      <button className="h-9 rounded-lg bg-ok px-3.5 text-[13px] font-semibold text-white">Verify</button>
                    </form>
                  )}
                  {r.status !== "rejected" && (
                    <form action={verifyResult} className="flex gap-2">
                      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="rejected" /><input type="hidden" name="back" value={back} />
                      <label className="sr-only" htmlFor={`reason-${r.id}`}>เหตุผลที่ Reject</label>
                      <input id={`reason-${r.id}`} name="reason" required placeholder="เหตุผล (นักวิ่งจะเห็น)" className="h-9 w-52 rounded-lg border border-[#cbd3e1] px-2.5 text-[13px]" />
                      <button className="h-9 rounded-lg border border-[#fca5a5] bg-white px-3.5 text-[13px] text-[#b91c1c]">Reject</button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

// Results -> table rows with registration number, distance label and event name.
export async function resultRows(results: WithId<RaceResult>[], withEvent = false): Promise<(ResultRow & { user_id: string })[]> {
  const regs = new Map((await getMany<Registration>(C.registrations, results.map((r) => r.registration_id))).map((r) => [r.id, r]));
  const events = new Map((await Promise.all([...new Set(results.map((r) => r.event_id))].map(getEvent))).filter(Boolean).map((e) => [e!.id, e!]));
  return results.map((r) => {
    const e = events.get(r.event_id);
    return {
      ...r,
      registrations: { reg_no: regs.get(r.registration_id)?.reg_no ?? "-", event_distances: { label: e?.distances.find((d) => d.id === r.distance_id)?.label ?? "" } },
      events: withEvent && e ? { name: e.name } : null,
    };
  });
}

export async function resultNames(rows: { id: string; user_id: string }[]) {
  if (!rows.length) return {};
  const by = await profileMap(rows.map((r) => r.user_id));
  return Object.fromEntries(rows.map((r) => [r.id, by.get(r.user_id)?.display_name ?? "นักวิ่ง"]));
}
