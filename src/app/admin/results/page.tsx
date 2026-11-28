import { createClient } from "@/lib/supabase/server";
import { StaffHead } from "@/components/staff-shell";
import { Alert, Empty } from "@/components/ui";
import { ResultsTable, resultNames, type ResultRow } from "@/components/results-table";

export default async function AdminResults({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("race_results").select("id,user_id,status,flags,distance_m,elapsed_seconds,avg_pace_s,completed,best_session_id,reject_reason,registrations(reg_no,event_distances(label)),events(name)").eq("status", "pending").order("updated_at").limit(50);
  const rows = (data ?? []) as unknown as (ResultRow & { user_id: string })[];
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
