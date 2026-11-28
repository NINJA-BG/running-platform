import { requireAdmin } from "@/lib/auth";
import { col, list, C, type RaceResult } from "@/lib/db";
import { StaffHead } from "@/components/staff-shell";
import { Alert, Empty } from "@/components/ui";
import { ResultsTable, resultNames, resultRows } from "@/components/results-table";

export default async function AdminResults({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const pending = (await list<RaceResult>(col(C.results).where("status", "==", "pending"))).sort((a, b) => a.updated_at.localeCompare(b.updated_at)).slice(0, 50);
  const rows = await resultRows(pending, true);
  const names = await resultNames(rows);
  return (
    <>
      <StaffHead title="ผลการแข่งขันรอตรวจ" sub="ผลที่ติดธงจากทุกกิจกรรม ปกติผู้จัดงานเป็นผู้ตัดสิน Admin ช่วยได้เมื่อจำเป็น" />
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">{sp.ok}</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      <section className="rounded-2xl border border-line-light bg-white">{rows.length === 0 ? <div className="p-6"><Empty dark={false} title="ไม่มีผลค้างตรวจ" /></div> : <ResultsTable rows={rows} names={names} back="/admin/results" />}</section>
    </>
  );
}
