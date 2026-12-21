import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getEvent, myResults, runnerStats, userAchievements, count, col, C } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { Stat } from "@/components/ui";
import { duration, km, pace, thDate } from "@/lib/format";
import { toggleSetting } from "@/app/actions/me";
import { ProfileForm } from "./profile-form";
import { AvatarPicker } from "./avatar";
import { StravaCard } from "./strava-card";
import { getLink } from "@/lib/strava";
import { stravaConfigured } from "@/lib/config";

export const metadata = { title: "ฉัน" };

export default async function Me({ searchParams }: { searchParams: Promise<{ strava?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser("/app/me");
  const p = user.profile;
  const [s, ach, results, followers, following, strava] = await Promise.all([
    runnerStats(user.id),
    userAchievements(user.id),
    myResults(user.id),
    count(col(C.follows).where("followee_id", "==", user.id)),
    count(col(C.follows).where("follower_id", "==", user.id)),
    getLink(user.id),
  ]);
  const ps = { followers, following };
  const done = results.filter((r) => r.completed).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const evs = await Promise.all(done.map((r) => getEvent(r.event_id)));
  const certs = done.flatMap((r, i) => (evs[i] ? [{ id: r.id, distance_m: r.distance_m, elapsed_seconds: r.elapsed_seconds, status: r.status, events: { name: evs[i]!.name, start_at: evs[i]!.start_at } }] : []));
  const switches = [
    ["is_public", "โปรไฟล์สาธารณะ", "ปิดแล้วเฉพาะเพื่อนเห็นหน้าเว็บและการวิ่งของคุณ", p.is_public],
    ["show_on_leaderboard", "แสดงชื่อบน Leaderboard", 'ปิดแล้วจะแสดงเป็น "นักวิ่งไม่ระบุชื่อ"', p.show_on_leaderboard],
    ["trim_route", "ซ่อนช่วงต้นและท้ายเส้นทาง", "ซ่อน 200 ม. แรกและสุดท้ายเมื่อคนอื่นดูเส้นทาง", p.trim_route],
    ["allow_follow", "ให้คนอื่นติดตามได้", "ปิดแล้วจะไม่มีคนติดตามคุณเพิ่ม", p.allow_follow],
    ["widget_public", "ข้อมูลสำหรับวิดเจต iPhone", p.username ? `เปิดแล้วระยะสัปดาห์นี้และนัดวิ่งถัดไป (ไม่มีสถานที่) อ่านได้จากลิงก์ /api/widget/${p.username}` : "ตั้งชื่อผู้ใช้ก่อน แล้วเปิดเพื่อให้วิดเจตอ่านระยะสัปดาห์นี้และนัดวิ่งถัดไป", p.widget_public ?? false],
  ] as const;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-8">
      <PageHead title="ฉัน" />
      <div className="flex flex-col gap-4 px-5">
        <header className="flex items-center gap-4">
          <AvatarPicker url={p.avatar_url} name={p.display_name} />
          <div className="min-w-0">
            <p className="truncate font-display text-2xl font-semibold">{p.display_name}</p>
            <p className="text-[13px] text-muted">{p.username ? `@${p.username}` : "ยังไม่ได้ตั้งชื่อผู้ใช้"} · {user.email}</p>
          </div>
        </header>
        <nav aria-label="ลัด" className="grid grid-cols-3 gap-2">
          <Link href="/app/friends?tab=followers" className="flex flex-col items-center rounded-2xl border border-line bg-card p-2.5"><span className="font-display text-xl font-semibold">{ps.followers}</span><span className="text-xs text-muted">ผู้ติดตาม</span></Link>
          <Link href="/app/friends?tab=following" className="flex flex-col items-center rounded-2xl border border-line bg-card p-2.5"><span className="font-display text-xl font-semibold">{ps.following}</span><span className="text-xs text-muted">กำลังติดตาม</span></Link>
          <Link href="/app/calendar" className="flex flex-col items-center justify-center rounded-2xl border border-line bg-card p-2.5 text-sm">ปฏิทิน</Link>
        </nav>
        <div className="grid grid-cols-2 gap-2">
          {p.username ? <Link href={`/u/${p.username}`} className="flex h-10 items-center justify-center rounded-full border border-lime text-[13px] font-semibold text-lime">ดูหน้าเว็บของฉัน</Link> : <span className="flex h-10 items-center justify-center rounded-full border border-line text-[13px] text-muted">ตั้งชื่อผู้ใช้เพื่อมีหน้าเว็บ</span>}
          <Link href="/app/notifications?tab=settings" className="flex h-10 items-center justify-center rounded-full border border-line-2 text-[13px]">ตั้งค่าแจ้งเตือน</Link>
        </div>

        <StravaCard configured={stravaConfigured()} link={strava ? { name: strava.athlete_name, lastSync: strava.last_sync_at } : null} status={sp.strava ?? null} />
        <section aria-label="สถิติรวม" className="grid grid-cols-2 gap-2.5">
          <Stat label="กิจกรรมที่เข้าร่วม" value={s.events} />
          <Stat label="ระยะรวม" value={km(s.distance_m, 1)} unit="กม." />
          <Stat label="เวลาวิ่งรวม" value={duration(s.moving_seconds)} />
          <Stat label="เพซเฉลี่ย" value={pace(s.distance_m ? s.moving_seconds / (s.distance_m / 1000) : null)} unit="/กม." />
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Achievement</h2>
          <div className="grid grid-cols-4 gap-2">
            {ach.map((a) => {
              const got = a.earned_at;
              return (
                <div key={a.code} title={`${a.name} · ${got ? `ได้เมื่อ ${thDate(got)}` : a.description}`} className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-card px-1 py-2.5 text-center">
                  <span aria-hidden="true" className={`flex size-10 items-center justify-center rounded-full font-display text-[13px] font-bold ${got ? "bg-lime text-ink" : "bg-line text-[#7a827e]"}`}>{a.short_label}</span>
                  <span className={`text-[11px] leading-tight ${got ? "" : "text-muted"}`}>{a.name}</span>
                  <span className="sr-only">{got ? `ได้แล้ว ${thDate(got)}` : `ยังไม่ได้: ${a.description}`}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">ใบประกาศ</h2>
          {certs.length === 0 ? <p className="text-sm text-muted">จบงานที่ผลผ่านการตรวจแล้ว ใบประกาศจะอยู่ที่นี่</p> : certs.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-card px-3.5 py-3">
              <div className="min-w-0"><p className="truncate text-sm font-medium">{c.events.name}</p><p className="text-xs text-muted">{km(c.distance_m)} กม. · {duration(c.elapsed_seconds)} · {c.status === "verified" ? "ผ่านการตรวจ" : c.status === "pending" ? "รอตรวจ" : "ไม่ผ่านการตรวจ"}</p></div>
              {c.status === "verified" ? <Link href={`/app/certificate/${c.id}`} className="shrink-0 rounded-full border border-lime px-3.5 py-2 text-[13px] font-semibold text-lime">เปิด / พิมพ์</Link> : null}
            </div>
          ))}
        </section>

        <details className="rounded-2xl border border-line bg-card p-4">
          <summary className="cursor-pointer font-semibold">แก้ไขโปรไฟล์และข้อมูลร่างกาย</summary>
          <div className="mt-4"><ProfileForm p={p} /></div>
        </details>

        <section className="flex flex-col">
          <h2 className="mb-1 font-semibold">ความเป็นส่วนตัว</h2>
          {switches.map(([k, n, d, on]) => (
            <div key={k} className="flex items-center gap-3 border-b border-[#1c2021] py-2.5">
              <div className="flex-1"><p className="text-sm">{n}</p><p className="text-xs text-muted">{d}</p></div>
              <form action={toggleSetting}>
                <input type="hidden" name="key" value={k} /><input type="hidden" name="value" value={on ? "0" : "1"} /><input type="hidden" name="back" value="/app/me" />
                <button role="switch" aria-checked={on} aria-label={n} className={`relative h-8 w-[52px] rounded-full ${on ? "bg-lime" : "bg-line-2"}`}>
                  <span aria-hidden="true" className={`absolute top-[3px] size-[26px] rounded-full ${on ? "left-[23px] bg-ink" : "left-[3px] bg-muted"}`} />
                </button>
              </form>
            </div>
          ))}
          <a href="/api/me/export" className="mt-3 flex h-11 items-center justify-center rounded-full border border-line-2 text-sm">ดาวน์โหลดข้อมูลของฉัน (JSON)</a>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
          <h2 className="font-semibold">จัดงานวิ่ง</h2>
          {user.orgs.length > 0 ? user.orgs.map((o) => <Link key={o.id} href={`/org/${o.id}`} className="text-sm text-lime">{o.name} ({o.status === "approved" ? "อนุมัติแล้ว" : o.status === "pending" ? "รออนุมัติ" : "ถูกระงับ"}) →</Link>) : <Link href="/org/new" className="text-sm text-lime">สมัครเป็นผู้จัดงาน →</Link>}
          {user.role === "admin" && <Link href="/admin" className="text-sm text-lime">ไปหน้า Admin →</Link>}
        </section>

        <form action="/auth/signout" method="post"><button className="h-11 w-full text-sm text-[#ff8a8a]">ออกจากระบบ</button></form>
      </div>
    </main>
  );
}
