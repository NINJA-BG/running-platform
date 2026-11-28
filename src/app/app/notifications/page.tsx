import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHead } from "@/components/page-head";
import { Empty } from "@/components/ui";
import { PushToggle } from "@/components/push-toggle";
import { markAllRead, openNotification, toggleSetting } from "@/app/actions/me";
import { thDate } from "@/lib/format";

export const metadata = { title: "การแจ้งเตือน" };

const ICON: Record<string, [string, string, string]> = {
  invite: ["ชวน", "#c6f432", "#0b0d0c"], follow: ["+", "#2f80ff", "#fff"], appointment: ["นัด", "#23282a", "#c6f432"],
  due: ["!", "#ff9f43", "#1f1300"], event_open: ["ใหม่", "#23282a", "#f4f6f2"], goal: ["✓", "#c6f432", "#0b0d0c"],
  result: ["ผล", "#23282a", "#c6f432"], system: ["i", "#23282a", "#f4f6f2"],
};

const TYPES = [
  ["event_open", "เปิดรับสมัครกิจกรรม", "งานใหม่จากผู้จัดที่คุณเคยร่วมงาน"],
  ["due", "ใกล้ถึงกำหนด", "ใกล้ปิดส่งผลแต่ยังวิ่งไม่ครบระยะ"],
  ["invite", "เพื่อนชวนวิ่ง", "มีคนชวนนัดวิ่ง หรือเข้ากลุ่มของคุณ"],
  ["appointment", "นัดหมายวิ่ง", "เตือนก่อนเวลานัด 1 วัน และ 30 นาที"],
  ["follow", "มีคนติดตาม", "เมื่อมีคนเริ่มติดตามคุณ"],
  ["goal", "ครบเป้าหมาย", "ครบระยะของงานที่สมัคร"],
  ["result", "ผลการตรวจ", "เมื่อผู้จัดตรวจผลของคุณ"],
  ["km_split", "แจ้งทุก 1 กม. ระหว่างวิ่ง", "แสดงบนจอ และสั่นสั้น ๆ บน Android"],
] as const;

export default async function Notifications({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "list" } = await searchParams;
  const user = await requireUser("/app/notifications");
  const supabase = await createClient();
  const [{ data: list }, { data: prefs }] = await Promise.all([
    supabase.from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(60),
    supabase.from("notification_prefs").select("*").eq("user_id", user.id).maybeSingle(),
  ]);
  const unread = (list ?? []).filter((n) => !n.read_at).length;
  const Switch = ({ k, on, name }: { k: string; on: boolean; name: string }) => (
    <form action={toggleSetting}>
      <input type="hidden" name="key" value={k} /><input type="hidden" name="value" value={on ? "0" : "1"} /><input type="hidden" name="back" value="/app/notifications?tab=settings" />
      <button role="switch" aria-checked={on} aria-label={name} className={`relative h-8 w-[52px] rounded-full ${on ? "bg-lime" : "bg-line-2"}`}>
        <span aria-hidden="true" className={`absolute top-[3px] size-[26px] rounded-full ${on ? "left-[23px] bg-ink" : "left-[3px] bg-muted"}`} />
      </button>
    </form>
  );

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 pb-6">
      <PageHead title={tab === "settings" ? "ตั้งค่าการแจ้งเตือน" : "การแจ้งเตือน"} back={tab === "settings" ? "/app/notifications" : "/app"}
        right={tab !== "settings" ? <Link href="/app/notifications?tab=settings" className="flex h-11 items-center rounded-full bg-card px-4 text-[13px]">ตั้งค่า</Link> : null} />
      <div className="flex flex-col gap-3 px-5">
        <PushToggle />
        {tab === "settings" ? (
          <div className="flex flex-col">
            <p className="mb-1 text-[13px] text-muted">เลือกเรื่องที่อยากให้แจ้ง</p>
            {TYPES.map(([k, n, d]) => (
              <div key={k} className="flex items-center gap-3 border-b border-[#1c2021] py-2.5">
                <div className="flex-1"><p className="text-sm">{n}</p><p className="text-xs text-muted">{d}</p></div>
                <Switch k={k} on={Boolean(prefs?.[k as keyof typeof prefs] ?? true)} name={n} />
              </div>
            ))}
            <h2 className="mb-1 mt-4 text-sm font-semibold">รูปแบบการเตือน</h2>
            {([["vibrate", "สั่นเมื่อมีแจ้งเตือน", "Android: สั่นตามประเภทแจ้งเตือน · iPhone สั่นตามการตั้งค่าเครื่อง ระหว่างวิ่งแจ้งบนจออย่างเดียว"], ["quiet_hours", "ช่วงเงียบ 22:00–06:00", "ไม่เด้งเตือนช่วงนี้ ยกเว้นเตือนนัดวิ่งเช้า"]] as const).map(([k, n, d]) => (
              <div key={k} className="flex items-center gap-3 border-b border-[#1c2021] py-2.5">
                <div className="flex-1"><p className="text-sm">{n}</p><p className="text-xs leading-relaxed text-muted">{d}</p></div>
                <Switch k={k} on={Boolean(prefs?.[k as keyof typeof prefs] ?? true)} name={n} />
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[13px] text-muted">ยังไม่อ่าน {unread}</span>
              {unread > 0 && <form action={markAllRead}><button className="min-h-11 text-[13px] text-lime">อ่านทั้งหมด</button></form>}
            </div>
            {(list ?? []).length === 0 ? <Empty title="ยังไม่มีการแจ้งเตือน" /> : (
              <ul className="flex flex-col gap-1.5">
                {(list ?? []).map((n) => {
                  const [ic, bg, fg] = ICON[n.type] ?? ICON.system;
                  return (
                    <li key={n.id}>
                      <form action={openNotification}>
                        <input type="hidden" name="id" value={n.id} /><input type="hidden" name="link" value={n.link ?? ""} />
                        <button className={`flex w-full gap-3 rounded-2xl border border-line p-3 text-left ${n.read_at ? "bg-ink-2" : "bg-card"}`}>
                          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full font-display text-[13px] font-bold" style={{ background: bg, color: fg }}>{ic}</span>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className={`text-sm leading-snug ${n.read_at ? "" : "font-semibold"}`}>{n.title}</span>
                            {n.body && <span className="text-[13px] leading-snug text-muted">{n.body}</span>}
                            <span className="text-[11px] text-[#7a827e]">{thDate(n.created_at, true)}</span>
                          </span>
                          {!n.read_at && <span aria-label="ยังไม่อ่าน" className="mt-1.5 size-2 shrink-0 rounded-full bg-lime" />}
                        </button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </main>
  );
}
