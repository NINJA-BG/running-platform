import { requireAdmin } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { StaffHead } from "@/components/staff-shell";
import { thDate } from "@/lib/format";

export default async function Audit({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = Math.max(0, Number((await searchParams).page ?? 0) || 0);
  await requireAdmin();
  const data = await auditLog(100, page * 100);
  const name = new Map(data.map((l) => [l.actor_id ?? "", l.actor?.display_name ?? (l.actor_id ?? "").slice(0, 8)]));
  return (
    <>
      <StaffHead title="Audit log" sub="บันทึกการเปลี่ยนสถานะ อนุมัติ ตรวจผล และเปลี่ยนสิทธิ์ทั้งหมด (แก้ไขหรือลบไม่ได้)" />
      <div className="overflow-x-auto rounded-2xl border border-line-light bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-xs text-slate-muted"><tr><th className="px-5 py-3 font-medium">เวลา</th><th className="px-3 py-3 font-medium">ผู้ทำ</th><th className="px-3 py-3 font-medium">การกระทำ</th><th className="px-3 py-3 font-medium">รายการ</th><th className="px-5 py-3 font-medium">รายละเอียด</th></tr></thead>
          <tbody>
            {data.map((l) => (
              <tr key={l.id} className="border-t border-[#eef1f6] align-top">
                <td className="whitespace-nowrap px-5 py-2.5">{thDate(l.created_at, true)}</td>
                <td className="px-3 py-2.5">{l.actor_id ? name.get(l.actor_id) ?? l.actor_id.slice(0, 8) : "ระบบ"}</td>
                <td className="px-3 py-2.5 font-medium">{l.action}</td>
                <td className="px-3 py-2.5 text-xs">{l.entity} {l.entity_id?.slice(0, 8)}</td>
                <td className="px-5 py-2.5"><code className="break-all text-xs text-slate-muted">{JSON.stringify(l.detail)}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex gap-3 text-sm">{page > 0 && <a href={`/admin/audit?page=${page - 1}`} className="text-royal">← ใหม่กว่า</a>}{data.length === 100 && <a href={`/admin/audit?page=${page + 1}`} className="text-royal">เก่ากว่า →</a>}</div>
    </>
  );
}
