import { createClient } from "@/lib/supabase/server";
import { StaffHead } from "@/components/staff-shell";
import { Alert } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { deleteCategory, saveCategory } from "@/app/actions/admin";

export default async function Categories({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("event_categories").select("*").order("sort");
  return (
    <>
      <StaffHead title="หมวดหมู่กิจกรรม" />
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">{sp.ok}</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      <div className="mb-5 overflow-hidden rounded-2xl border border-line-light bg-white">
        {(data ?? []).map((c) => (
          <div key={c.id} className="flex items-center justify-between border-t border-[#eef1f6] px-5 py-3 first:border-t-0">
            <span>{c.name} <span className="text-xs text-slate-muted">{c.slug}</span></span>
            <form action={deleteCategory}><input type="hidden" name="id" value={c.id} /><ConfirmButton message={`ลบหมวด ${c.name}? กิจกรรมในหมวดนี้จะกลายเป็นไม่ระบุหมวด`} className="text-sm text-bad">ลบ</ConfirmButton></form>
          </div>
        ))}
      </div>
      <form action={saveCategory} className="flex flex-wrap items-end gap-3 rounded-2xl border border-line-light bg-white p-4">
        <label className="flex flex-col gap-1 text-sm">ชื่อ<input name="name" required className="h-10 rounded-lg border border-[#cbd3e1] px-3" /></label>
        <label className="flex flex-col gap-1 text-sm">ชื่อย่อ<input name="slug" required pattern="[a-z0-9-]{2,40}" className="h-10 rounded-lg border border-[#cbd3e1] px-3" /></label>
        <label className="flex flex-col gap-1 text-sm">ลำดับ<input name="sort" type="number" defaultValue={10} className="h-10 w-20 rounded-lg border border-[#cbd3e1] px-3" /></label>
        <button className="h-10 rounded-lg bg-royal px-4 text-sm font-semibold text-white">+ เพิ่มหมวดหมู่</button>
      </form>
    </>
  );
}
