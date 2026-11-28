import { requireAdmin } from "@/lib/auth";
import { getReminderConfig } from "@/lib/db";
import { StaffHead } from "@/components/staff-shell";
import { Alert } from "@/components/ui";
import { saveReminders } from "@/app/actions/admin";

export const metadata = { title: "ตั้งเวลาแจ้งเตือน" };

export default async function AdminNotifications({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const c = await getReminderConfig();
  const row = "flex flex-wrap items-center gap-3 border-t border-[#eef1f6] px-5 py-4 first:border-t-0";
  const box = "h-5 w-5 accent-[#1f4fd8]";
  const num = "h-10 w-24 rounded-lg border border-[#cbd3e1] px-3 text-right";
  return (
    <>
      <StaffHead title="ตั้งเวลาแจ้งเตือน" />
      <p className="mb-4 max-w-2xl text-sm text-slate-muted">
        ใช้กับนัดวิ่ง วิ่งกลุ่ม และงานวิ่งทุกงาน ผู้ใช้ทั่วไปปรับเองไม่ได้ ระบบเช็กทุกนาทีเมื่อมีคนใช้งาน และทุก 5 นาทีจากตัวตั้งเวลา
        ถ้าเลยเวลาเริ่มไปเกิน 20 นาทีจะไม่ส่งแจ้งเตือน &quot;ถึงเวลาแล้ว&quot;
      </p>
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">{sp.ok}</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      <form action={saveReminders} className="max-w-2xl overflow-hidden rounded-2xl border border-line-light bg-white">
        <div className={row}>
          <input id="adv" type="checkbox" name="advance_enabled" defaultChecked={c.advance_enabled} className={box} />
          <label htmlFor="adv" className="flex-1 font-semibold">เตือนล่วงหน้า</label>
          <label className="flex items-center gap-2 text-sm">ก่อนเริ่ม<input name="advance_hours" type="number" min={3} max={72} defaultValue={c.advance_hours} className={num} />ชั่วโมง</label>
        </div>
        <div className={row}>
          <input id="bef" type="checkbox" name="before_enabled" defaultChecked={c.before_enabled} className={box} />
          <label htmlFor="bef" className="flex-1 font-semibold">เตือนก่อนเวลา</label>
          <label className="flex items-center gap-2 text-sm">ก่อนเริ่ม<input name="before_minutes" type="number" min={5} max={120} defaultValue={c.before_minutes} className={num} />นาที</label>
        </div>
        <div className={row}>
          <input id="st" type="checkbox" name="start_enabled" defaultChecked={c.start_enabled} className={box} />
          <label htmlFor="st" className="flex-1 font-semibold">เตือนเมื่อถึงเวลา</label>
          <span className="text-sm text-slate-muted">กดแล้วเข้าหน้าวิ่งทันที</span>
        </div>
        <div className="border-t border-[#eef1f6] px-5 py-4">
          <button className="h-10 rounded-lg bg-royal px-5 text-sm font-semibold text-white">บันทึก</button>
        </div>
      </form>
    </>
  );
}
