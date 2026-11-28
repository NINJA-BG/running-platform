import Link from "next/link";
import { configChecklist, isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { connection } from "next/server";

export const metadata = { title: "ตั้งค่าระบบ" };

async function checkDatabase(): Promise<{ ok: boolean; detail: string }> {
  if (!isSupabaseConfigured()) return { ok: false, detail: "ยังไม่ได้ใส่ Supabase URL และ key จึงยังไม่ได้ลองเชื่อมต่อ" };
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("event_categories").select("id", { count: "exact", head: true });
    if (error) {
      if (/relation .* does not exist|Could not find the table/i.test(error.message)) {
        return { ok: false, detail: "เชื่อมต่อได้ แต่ยังไม่พบตารางของระบบ: ยังไม่ได้รันไฟล์ใน supabase/migrations" };
      }
      return { ok: false, detail: `เชื่อมต่อไม่สำเร็จ: ${error.message}` };
    }
    const { error: fnErr } = await supabase.rpc("refresh_event_statuses");
    if (fnErr) return { ok: false, detail: `พบตารางแล้ว แต่เรียกฟังก์ชันไม่ได้: ${fnErr.message}` };
    return { ok: true, detail: "เชื่อมต่อฐานข้อมูลสำเร็จ และพบตารางกับฟังก์ชันของระบบครบ" };
  } catch (e) {
    return { ok: false, detail: `เชื่อมต่อไม่สำเร็จ: ${(e as Error).message}` };
  }
}

export default async function SetupPage() {
  await connection();
  const items = configChecklist();
  const db = await checkDatabase();
  return (
    <main className="theme-staff min-h-dvh">
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-5 py-10">
        <div>
          <Link href="/" className="text-sm text-royal">← หน้าแรก</Link>
          <h1 className="mt-2 font-display text-3xl font-semibold text-navy">สถานะการตั้งค่าระบบ</h1>
          <p className="mt-1 text-slate-muted">หน้านี้ตรวจค่าจริงจากเซิร์ฟเวอร์ทุกครั้งที่เปิด ไม่แสดงค่าลับ บอกแค่ว่ามีหรือไม่มี วิธีตั้งค่าทีละขั้นอยู่ในไฟล์ SETUP.md ของโปรเจกต์</p>
        </div>
        <section className={`rounded-2xl border p-5 ${db.ok ? "border-[#86efac] bg-[#f0fdf4]" : "border-[#fcd34d] bg-[#fffbeb]"}`}>
          <h2 className="font-semibold">{db.ok ? "ฐานข้อมูล: เชื่อมต่อแล้ว" : "ฐานข้อมูล: ยังใช้งานไม่ได้"}</h2>
          <p className="mt-1 text-sm">{db.detail}</p>
        </section>
        <section className="overflow-hidden rounded-2xl border border-line-light bg-white">
          <table className="w-full text-sm">
            <thead className="bg-bg-light text-left text-xs text-slate-muted">
              <tr><th className="px-4 py-2.5 font-medium">ค่า</th><th className="px-4 py-2.5 font-medium">สถานะ</th><th className="hidden px-4 py-2.5 font-medium sm:table-cell">ใช้ทำอะไร / หาได้จากไหน</th></tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.key} className="border-t border-line-light align-top">
                  <td className="px-4 py-3"><div className="font-medium">{i.label}</div><code className="text-xs text-slate-muted">{i.key}</code></td>
                  <td className="px-4 py-3">
                    {i.present ? <span className="font-semibold text-ok">ตั้งค่าแล้ว</span> : <span className={`font-semibold ${i.required ? "text-bad" : "text-warn"}`}>{i.required ? "ยังไม่ได้ตั้ง (จำเป็น)" : "ยังไม่ได้ตั้ง"}</span>}
                  </td>
                  <td className="hidden px-4 py-3 text-slate-muted sm:table-cell">{i.purpose}<br /><span className="text-xs">{i.where}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <p className="text-sm text-slate-muted">ค่าที่ขึ้นต้นด้วย NEXT_PUBLIC_ ต้อง build ใหม่หลังเปลี่ยน (เช่น Redeploy บน Vercel)</p>
      </div>
    </main>
  );
}
