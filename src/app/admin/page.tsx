import { requireAdmin } from "@/lib/auth";
import { adminStats, auditLog, refreshEventStatuses } from "@/lib/db";
import { StaffHead } from "@/components/staff-shell";
import { Stat } from "@/components/ui";
import { thDate } from "@/lib/format";

export const metadata = { title: "Admin" };

export default async function AdminHome() {
  await requireAdmin();
  await refreshEventStatuses();
  const [s, logs] = await Promise.all([adminStats(), auditLog(15)]);
  const name = new Map(logs.map((l) => [l.actor_id ?? "", l.actor?.display_name ?? "ผู้ใช้"]));
  return (
    <>
      <StaffHead title="ภาพรวมระบบ" sub={`ข้อมูล ณ ${thDate(new Date().toISOString(), true)}`} />
      <section className="mb-6 grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
        <Stat dark={false} label="ผู้ใช้ทั้งหมด" value={(s.users ?? 0).toLocaleString()} />
        <Stat dark={false} label="นักวิ่ง" value={(s.runners ?? 0).toLocaleString()} />
        <Stat dark={false} label="Organizer" value={s.organizers ?? 0} note={s.organizers_pending ? `รออนุมัติ ${s.organizers_pending}` : undefined} />
        <Stat dark={false} label="กิจกรรมทั้งหมด" value={s.events ?? 0} note={`เปิดอยู่ ${s.events_active ?? 0} · รออนุมัติ ${s.events_pending ?? 0}`} />
        <Stat dark={false} label="การสมัคร" value={(s.registrations ?? 0).toLocaleString()} />
        <Stat dark={false} label="รอบวิ่ง" value={(s.sessions ?? 0).toLocaleString()} note={`เริ่มใน 7 วันล่าสุด ${s.sessions_7d ?? 0}`} />
      </section>
      <section className="rounded-2xl border border-line-light bg-white">
        <h2 className="border-b border-line-light px-5 py-4 font-semibold">กิจกรรมล่าสุดในระบบ</h2>
        {logs.length === 0 ? <p className="px-5 py-6 text-sm text-slate-muted">ยังไม่มี</p> : logs.map((l) => (
          <div key={l.id} className="flex flex-wrap justify-between gap-2 border-t border-[#eef1f6] px-5 py-2.5 text-sm first:border-t-0">
            <span><b>{l.actor_id ? name.get(l.actor_id) ?? "ผู้ใช้" : "ระบบ"}</b> · {l.action} · <span className="text-slate-muted">{l.entity}</span></span>
            <span className="text-xs text-slate-muted">{thDate(l.created_at, true)}</span>
          </div>
        ))}
      </section>
    </>
  );
}
