import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getEventRoutes, getOrganizer, listEventsByStatus } from "@/lib/db";
import { StaffHead } from "@/components/staff-shell";
import { Alert, Badge, Empty } from "@/components/ui";
import { setEventStatus } from "@/app/actions/org";
import { EVENT_STATUS_TH, EVENT_STATUS_TONE, EVENT_TYPE_TH, COMP_TYPE_TH } from "@/components/status";
import { thDate } from "@/lib/format";

export default async function AdminEvents({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; all?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const pendingRaw = (await listEventsByStatus("pending_approval")).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  const allRaw = sp.all ? (await listEventsByStatus()).sort((a, b) => b.start_at.localeCompare(a.start_at)).slice(0, 200) : null;
  const orgIds = [...new Set([...pendingRaw, ...(allRaw ?? [])].map((e) => e.organizer_id))];
  const orgs = new Map((await Promise.all(orgIds.map(getOrganizer))).filter(Boolean).map((o) => [o!.id, o!.name]));
  const pending = await Promise.all(pendingRaw.map(async (e) => ({
    ...e, organizers: { name: orgs.get(e.organizer_id) ?? "" }, event_distances: e.distances.map((d) => ({ id: d.id, label: d.label })),
    event_routes: (await getEventRoutes(e)).map((r) => ({ distance_id: r.distance_id })),
  })));
  const all = allRaw?.map((e) => ({ id: e.id, name: e.name, status: e.status, start_at: e.start_at, organizers: { name: orgs.get(e.organizer_id) ?? "" } })) ?? null;
  return (
    <>
      <StaffHead title="อนุมัติกิจกรรม" sub="กิจกรรมจะเปิดให้นักวิ่งเห็นหลังอนุมัติเท่านั้น" actions={<Link href={sp.all ? "/admin/events" : "/admin/events?all=1"} className="text-sm text-royal">{sp.all ? "ดูเฉพาะรออนุมัติ" : "ดูกิจกรรมทั้งหมด"}</Link>} />
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">{sp.ok}</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      {all ? (
        <div className="overflow-x-auto rounded-2xl border border-line-light bg-white">
          <table className="w-full min-w-[600px] text-sm"><tbody>
            {all.map((e) => (
              <tr key={e.id} className="border-t border-[#eef1f6] first:border-t-0">
                <td className="px-5 py-3"><Link href={`/events/${e.id}`} className="font-medium text-royal">{e.name}</Link><div className="text-xs text-slate-muted">{e.organizers.name}</div></td>
                <td className="px-3 py-3">{thDate(e.start_at)}</td>
                <td className="px-5 py-3"><Badge tone={EVENT_STATUS_TONE[e.status]}>{EVENT_STATUS_TH[e.status]}</Badge></td>
                <td className="px-5 py-3 text-right">
                  {["published", "registration_closed", "ongoing"].includes(e.status) && (
                    <form action={setEventStatus} className="inline-flex gap-2"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="archived" /><input type="hidden" name="back" value="/admin/events?all=1" /><input name="reason" required placeholder="เหตุผลที่ระงับ" className="h-8 w-40 rounded border border-[#cbd3e1] px-2 text-xs" /><button className="h-8 rounded border border-[#fca5a5] px-2 text-xs text-[#b91c1c]">ระงับ</button></form>
                  )}
                </td>
              </tr>
            ))}
          </tbody></table>
        </div>
      ) : pending.length === 0 ? <Empty dark={false} title="ไม่มีกิจกรรมรออนุมัติ" /> : (
        <div className="flex flex-col gap-3.5">
          {pending.map((e) => {
            const missing = e.event_type === "onsite" ? e.event_distances.filter((d) => !e.event_routes.some((r) => r.distance_id === d.id)) : [];
            const ok = e.event_distances.length > 0 && missing.length === 0;
            return (
              <article key={e.id} className="flex flex-col gap-3.5 rounded-2xl border border-line-light bg-white p-5">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="min-w-0 flex-[1_1_320px]">
                    <div className="flex flex-wrap items-center gap-2"><Link href={`/events/${e.id}`} className="text-[17px] font-semibold">{e.name}</Link><Badge tone="info">{EVENT_TYPE_TH[e.event_type]} · {COMP_TYPE_TH[e.competition_type]}</Badge></div>
                    <p className="text-[13px] text-slate-muted">{e.organizers.name} · ส่งเมื่อ {thDate(e.updated_at, true)} · งาน {thDate(e.start_at)} – {thDate(e.end_at)}</p>
                    <p className="text-[13px]">{e.event_distances.map((d) => d.label).join(" / ") || "ยังไม่มีระยะ"} · {e.max_participants ? `รับ ${e.max_participants} คน` : "ไม่จำกัดจำนวน"}</p>
                  </div>
                  <div className="text-[13px]"><span className="block text-xs text-slate-muted">ตรวจอัตโนมัติ</span><span className={ok ? "text-ok" : "text-warn"}>{ok ? "ครบทุกช่องที่จำเป็น" : missing.length ? `ขาดเส้นทาง ${missing.map((m) => m.label).join(", ")}` : "ยังไม่มีระยะ"}</span></div>
                  <form action={setEventStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="published" /><input type="hidden" name="back" value="/admin/events" />
                    <button disabled={!ok} className="h-10 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:bg-[#a7b4cf]">อนุมัติ</button></form>
                </div>
                <form action={setEventStatus} className="flex flex-wrap items-end gap-2 rounded-xl border border-[#fcd34d] bg-[#fffbeb] p-3">
                  <input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="draft" /><input type="hidden" name="back" value="/admin/events" />
                  <label className="flex flex-1 flex-col gap-1 text-sm text-[#78350f]">เหตุผลที่ส่งกลับ (ผู้จัดจะเห็นข้อความนี้)
                    <input name="reason" required defaultValue={missing.length ? `ยังไม่ได้วาดเส้นทาง ${missing.map((m) => m.label).join(", ")} กรุณาเพิ่มก่อนส่งใหม่` : ""} className="h-10 rounded-lg border border-[#e5c76b] bg-white px-3 text-sm text-slate-ink" />
                  </label>
                  <button className="h-10 rounded-lg bg-[#b45309] px-4 text-sm font-semibold text-white">ส่งกลับให้แก้ไข</button>
                </form>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
