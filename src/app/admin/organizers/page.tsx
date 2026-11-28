import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listOrganizers } from "@/lib/db";
import { StaffHead } from "@/components/staff-shell";
import { Alert, Badge, Empty } from "@/components/ui";
import { reviewOrganizer } from "@/app/actions/admin";
import { thDate } from "@/lib/format";

export default async function AdminOrganizers({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const rank = { pending: 0, approved: 1, suspended: 2 } as Record<string, number>;
  const data = (await listOrganizers()).sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || b.created_at.localeCompare(a.created_at));
  return (
    <>
      <StaffHead title="Organizer" sub="อนุมัติก่อนผู้จัดงานจะสร้างกิจกรรมได้" />
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">{sp.ok}</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      {data.length === 0 ? <Empty dark={false} title="ยังไม่มีผู้จัดงาน" /> : (
        <div className="flex flex-col gap-3">
          {data.map((o) => (
            <article key={o.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-line-light bg-white p-4">
              <div className="min-w-0 flex-[1_1_300px]">
                <div className="flex items-center gap-2"><Link href={`/org/${o.id}`} className="font-semibold">{o.name}</Link><Badge tone={o.status === "approved" ? "ok" : o.status === "pending" ? "warn" : "bad"}>{o.status === "approved" ? "อนุมัติแล้ว" : o.status === "pending" ? "รออนุมัติ" : "ระงับ"}</Badge></div>
                <p className="text-xs text-slate-muted">{o.slug} · {o.contact_email ?? "ไม่มีอีเมลติดต่อ"} · สมัคร {thDate(o.created_at)}</p>
                {o.description && <p className="mt-1 text-sm">{o.description}</p>}
                {o.reject_reason && <p className="mt-1 text-xs text-bad">เหตุผล: {o.reject_reason}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {o.status !== "approved" && <form action={reviewOrganizer}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="approved" /><button className="h-9 rounded-lg bg-royal px-4 text-sm font-semibold text-white">อนุมัติ</button></form>}
                {o.status !== "suspended" && (
                  <form action={reviewOrganizer} className="flex gap-2"><input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="suspended" />
                    <label className="sr-only" htmlFor={`r-${o.id}`}>เหตุผล</label><input id={`r-${o.id}`} name="reason" required placeholder="เหตุผล" className="h-9 w-40 rounded-lg border border-[#cbd3e1] px-2 text-sm" />
                    <button className="h-9 rounded-lg border border-[#fca5a5] px-3 text-sm text-[#b91c1c]">{o.status === "pending" ? "ไม่อนุมัติ" : "ระงับ"}</button></form>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
