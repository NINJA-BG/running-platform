import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { StaffHead } from "@/components/staff-shell";
import { Alert, Empty, LinkButton, Stat } from "@/components/ui";
import { ResultsTable, resultNames, type ResultRow } from "@/components/results-table";
import { thDate } from "@/lib/format";
import { COMP_TYPE_TH, EVENT_TYPE_TH } from "@/components/status";

export default async function OrgDashboard({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { orgId } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  await supabase.rpc("refresh_event_statuses");
  const [{ data: s }, { data: live }, { data: flagged }] = await Promise.all([
    supabase.rpc("organizer_stats", { p_org: orgId }),
    supabase.from("events").select("id,name,event_type,competition_type,start_at,end_at").eq("organizer_id", orgId).eq("status", "ongoing").order("start_at"),
    supabase.from("race_results").select("id,user_id,status,flags,distance_m,elapsed_seconds,avg_pace_s,completed,best_session_id,reject_reason,registrations(reg_no,event_distances(label)),events!inner(name,organizer_id)")
      .eq("events.organizer_id", orgId).eq("status", "pending").order("updated_at").limit(30),
  ]);
  const st = (s ?? {}) as Record<string, number>;
  const lives = await Promise.all((live ?? []).map((e) => supabase.rpc("event_live_status", { p_event: e.id }).then((r) => ({ e, v: r.data as Record<string, number> | null }))));
  const rows = (flagged ?? []) as unknown as (ResultRow & { user_id: string })[];
  const names = await resultNames(rows);
  return (
    <>
      <StaffHead title="ภาพรวม" sub={`ข้อมูล ณ ${thDate(new Date().toISOString(), true)}`} actions={<LinkButton tone="blue" href={`/org/${orgId}/events/new`}>+ สร้างกิจกรรม</LinkButton>} />
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">{sp.ok}</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      <section aria-label="ตัวเลขสรุป" className="mb-6 grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
        <Stat dark={false} label="กิจกรรมทั้งหมด" value={st.events ?? 0} note={`เปิดอยู่ ${st.events_open ?? 0} · ร่าง ${st.events_draft ?? 0} · รออนุมัติ ${st.events_pending ?? 0}`} />
        <Stat dark={false} label="ผู้สมัคร" value={(st.registrations ?? 0).toLocaleString()} note="ทุกกิจกรรม" />
        <Stat dark={false} label="ผู้เข้าร่วมจริง" value={(st.participants ?? 0).toLocaleString()} note="วิ่งจบอย่างน้อย 1 ครั้ง" />
        <Stat dark={false} label="เข้าเส้นชัย / ครบระยะ" value={(st.finishers ?? 0).toLocaleString()} note="ผล Verified แล้ว" />
      </section>
      {lives.map(({ e, v }) => {
        const tot = Math.max((v?.registered ?? 0), 1);
        const parts = [["ยังไม่เริ่ม", v?.not_started ?? 0, "#cbd3e1"], ["กำลังวิ่งตอนนี้", v?.running ?? 0, "#16a34a"], ["วิ่งแล้ว ยังไม่ครบ", v?.in_progress ?? 0, "#2f80ff"], ["ครบระยะ", v?.finished ?? 0, "#0b1f4b"]] as const;
        return (
          <section key={e.id} className="mb-6 flex flex-col gap-3 rounded-2xl border border-line-light bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5"><span className="rounded-full bg-ok px-2.5 py-0.5 text-xs font-semibold text-white">Ongoing</span><Link href={`/org/${orgId}/events/${e.id}`} className="text-[17px] font-semibold">{e.name}</Link></div>
              <span className="text-[13px] text-slate-muted">{EVENT_TYPE_TH[e.event_type]} · {COMP_TYPE_TH[e.competition_type]} · {thDate(e.start_at)} – {thDate(e.end_at)}</span>
            </div>
            <div role="img" aria-label={parts.map(([l, n]) => `${l} ${n} คน`).join(", ")} className="flex h-3.5 gap-0.5 overflow-hidden rounded-full">
              {parts.map(([l, n, c]) => n > 0 && <div key={l} style={{ flex: n / tot, background: c }} />)}
            </div>
            <div className="flex flex-wrap gap-5 text-[13px] text-[#334155]">{parts.map(([l, n, c]) => <span key={l} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: c }} />{l} {n}</span>)}</div>
          </section>
        );
      })}
      <section className="rounded-2xl border border-line-light bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-light px-5 py-4">
          <div><h2 className="text-[17px] font-semibold">ผลรอตรวจสอบ</h2><p className="text-[13px] text-slate-muted">ผลที่ระบบติดธงเท่านั้น ผลปกติผ่านอัตโนมัติ</p></div>
          <span className="text-sm text-slate-muted">เหลือ {rows.length} รายการ</span>
        </div>
        {rows.length === 0 ? <div className="p-6"><Empty dark={false} title="ตรวจครบแล้ว ไม่มีผลค้างตรวจ" /></div> : <ResultsTable rows={rows} names={names} back={`/org/${orgId}`} />}
      </section>
    </>
  );
}
