import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/page-head";
import { toggleSetting } from "@/app/actions/me";

export const metadata = { title: "ความเป็นส่วนตัว" };

export default async function Privacy() {
  const user = await requireUser("/app/me/privacy");
  const p = user.profile;
  const switches = [
    ["is_public", "โปรไฟล์สาธารณะ", "ปิดแล้วเฉพาะเพื่อนเห็นหน้าเว็บและการวิ่งของคุณ", p.is_public],
    ["show_on_leaderboard", "แสดงชื่อบน Leaderboard", 'ปิดแล้วจะแสดงเป็น "นักวิ่งไม่ระบุชื่อ"', p.show_on_leaderboard],
    ["trim_route", "ซ่อนช่วงต้นและท้ายเส้นทาง", "ซ่อน 200 ม. แรกและสุดท้ายเมื่อคนอื่นดูเส้นทาง", p.trim_route],
    ["allow_follow", "ให้คนอื่นติดตามได้", "ปิดแล้วจะไม่มีคนติดตามคุณเพิ่ม", p.allow_follow],
    ["widget_public", "ข้อมูลสำหรับวิดเจต iPhone", p.username ? `เปิดแล้วระยะสัปดาห์นี้และนัดวิ่งถัดไป (ไม่มีสถานที่) อ่านได้จากลิงก์ /api/widget/${p.username}` : "ตั้งชื่อผู้ใช้ก่อน แล้วเปิดเพื่อให้วิดเจตอ่านระยะสัปดาห์นี้และนัดวิ่งถัดไป", p.widget_public ?? false],
  ] as const;
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 pb-8">
      <PageHead title="ความเป็นส่วนตัว" back="/app/me" />
      <section className="mx-5 flex flex-col rounded-2xl border border-line bg-card px-4">
          {switches.map(([k, n, d, on]) => (
            <div key={k} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
              <div className="flex-1"><p className="text-sm">{n}</p><p className="text-xs text-muted">{d}</p></div>
              <form action={toggleSetting}>
                <input type="hidden" name="key" value={k} /><input type="hidden" name="value" value={on ? "0" : "1"} /><input type="hidden" name="back" value="/app/me/privacy" />
                <button role="switch" aria-checked={on} aria-label={n} className={`relative h-8 w-[52px] rounded-full ${on ? "bg-lime" : "bg-line-2"}`}>
                  <span aria-hidden="true" className={`absolute top-[3px] size-[26px] rounded-full ${on ? "left-[23px] bg-ink" : "left-[3px] bg-muted"}`} />
                </button>
              </form>
            </div>
          ))}
      </section>
      <a href="/api/me/export" className="mx-5 flex h-11 items-center justify-center rounded-full border border-line-2 text-sm">ดาวน์โหลดข้อมูลของฉัน (JSON)</a>
    </main>
  );
}
