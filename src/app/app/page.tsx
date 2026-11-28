import { kickScheduler } from "@/lib/scheduler";
import { nowMs } from "@/lib/time";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { ACTIVE_STATUSES, activeSession, myRegistrations, mySessions, runnerStats, unreadCount } from "@/lib/db";
import { Avatar, Card, Empty } from "@/components/ui";
import { InstallBanner } from "@/components/install-banner";
import { duration, km, pace, thDate } from "@/lib/format";

export const metadata = { title: "หน้าหลัก" };

export default async function RunnerHome() {
  kickScheduler();
  const user = await requireUser();
  const [stats, regs, sessions, unread, active] = await Promise.all([
    runnerStats(user.id),
    myRegistrations(user.id),
    mySessions(user.id, 1),
    unreadCount(user.id),
    activeSession(user.id),
  ]);
  const last = sessions[0] ?? null;
  const list = regs.filter((r) => r.status === "registered" && ACTIVE_STATUSES.includes(r.event.status) && r.distance).slice(0, 5)
    .map((r) => ({ id: r.id, reg_no: r.reg_no, events: r.event, event_distances: r.distance!, race_results: r.result }));
  const days = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
  const maxDay = Math.max(...stats.week_days.map(Number), 1);
  const today = (new Date(nowMs() + 7 * 3600e3).getUTCDay() + 6) % 7;
  const resumeHref = active ? `/app/run?${active.registration_id ? `registration=${active.registration_id}` : active.group_id ? `group=${active.group_id}` : "free=1"}` : null;
  const runnable = list.find((r) => r.events.status !== "published" || Date.parse(r.events.start_at) <= nowMs());

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-5 pt-6">
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[13px] text-muted">{new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", weekday: "long", day: "numeric", month: "short" }).format(new Date())}</p>
          <h1 className="font-display text-[28px] font-semibold leading-tight">พร้อมวิ่งไหม, {user.profile.display_name}?</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/app/notifications" aria-label={`การแจ้งเตือน ยังไม่อ่าน ${unread ?? 0} รายการ`} className="relative flex size-11 items-center justify-center rounded-full bg-card">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" /></svg>
            {(unread ?? 0) > 0 && <span aria-hidden="true" className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-lime px-1 text-[11px] font-bold text-ink">{unread}</span>}
          </Link>
          <Link href="/app/me" aria-label="โปรไฟล์"><Avatar url={user.profile.avatar_url} name={user.profile.display_name} size={44} /></Link>
        </div>
      </header>

      <InstallBanner />

      <div className="grid grid-cols-2 gap-2.5">
        <Link href="/app/calendar" className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-card text-sm">ปฏิทินนัดวิ่ง</Link>
        <Link href="/app/friends" className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-card text-sm">เพื่อน</Link>
      </div>

      <Card className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <span className="text-[13px] font-medium text-muted">ระยะสัปดาห์นี้</span>
          <span className="text-[13px] text-muted">เฉลี่ย 4 สัปดาห์ก่อน {km(stats.prev4_week_avg_m, 1)} กม.</span>
        </div>
        <span className="font-display text-4xl font-semibold leading-none tabular">{km(stats.week_distance_m, 1)}<span className="ml-1.5 text-[15px] font-normal text-muted">กม.</span></span>
        <div className="grid h-16 grid-cols-7 items-end gap-1.5">
          {stats.week_days.map((m, i) => (
            <div key={i} className="flex flex-col items-center gap-1.5">
              <div className="w-full rounded" style={{ height: Math.max(4, Math.round((Number(m) / maxDay) * 44)), background: i === today ? "#c6f432" : Number(m) > 0 ? "#3a4240" : "#23282a" }} title={`${km(m, 1)} กม.`} />
              <span className={`text-[11px] ${i === today ? "text-lime" : "text-muted"}`}>{days[i]}</span>
            </div>
          ))}
        </div>
      </Card>

      {resumeHref ? (
        <Link href={resumeHref} className="flex min-h-28 items-center justify-between rounded-[20px] bg-lime p-5 text-ink">
          <div><p className="text-[13px] font-semibold">มีรอบวิ่งค้างอยู่</p><p className="font-display text-4xl font-extrabold italic leading-none">วิ่งต่อ</p></div>
          <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-ink text-lime">▶</span>
        </Link>
      ) : (
        <Link href={runnable ? `/app/run?registration=${runnable.id}` : "/app/run"} className="flex min-h-28 items-center justify-between rounded-[20px] bg-lime p-5 text-ink">
          <div>
            <p className="text-[13px] font-semibold">เริ่มบันทึก GPS</p>
            <p className="font-display text-[44px] font-extrabold italic leading-none">เริ่มวิ่ง</p>
            <p className="text-[13px] font-medium">{runnable ? `นับเข้า: ${runnable.events.name}` : "วิ่งส่วนตัว หรือเลือกงานที่สมัคร"}</p>
          </div>
          <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-ink text-xl text-lime">▶</span>
        </Link>
      )}

      <Link href="/app/groups" className="flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-card px-3.5">
        <span className="flex-1"><span className="block text-[15px] font-semibold">วิ่งกลุ่ม</span><span className="text-xs text-muted">สร้างกลุ่ม หรือเข้าร่วมด้วยรหัส</span></span>
        <span aria-hidden="true" className="text-muted">›</span>
      </Link>

      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between"><h2 className="text-[15px] font-semibold">งานที่สมัครไว้</h2><Link href="/app/my-events" className="text-[13px] text-lime">ดูทั้งหมด</Link></div>
        {list.length === 0 ? (
          <Empty title="ยังไม่ได้สมัครงาน"><Link href="/events" className="text-lime">ดูกิจกรรมที่เปิดรับ</Link></Empty>
        ) : list.map((r) => {
          const res = r.race_results;
          const done = Number(res?.distance_m ?? 0);
          const pct = Math.min(100, Math.round((done / r.event_distances.distance_m) * 100));
          return (
            <div key={r.id} className="flex flex-col gap-2.5 rounded-2xl border border-line bg-card px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <Link href={`/events/${r.events.id}`} className="min-w-0"><p className="font-semibold">{r.events.name}</p><p className="text-xs text-muted">{r.event_distances.label} · ถึง {thDate(r.events.end_at)} · {r.reg_no}</p></Link>
                {res?.completed && <span className="rounded-full bg-lime px-2.5 py-0.5 text-xs font-semibold text-ink">ครบแล้ว</span>}
              </div>
              {r.events.competition_type === "distance" && (
                <div className="flex items-center gap-2.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded bg-line"><div className="h-full bg-lime" style={{ width: `${pct}%` }} /></div>
                  <span className="text-[13px] text-muted">{km(done, 1)} / {km(r.event_distances.distance_m, 1)} กม.</span>
                </div>
              )}
              {canRunNow(r.events) && !res?.completed && (
                <Link href={`/app/run?registration=${r.id}`} className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-lime text-sm font-semibold text-ink">▶ วิ่งงานนี้</Link>
              )}
            </div>
          );
        })}
      </section>

      {last && (
        <Link href={`/app/runs/${last.id}`} className="flex items-center gap-4 rounded-2xl border border-line bg-card px-4 py-3.5">
          <div className="flex-1">
            <p className="text-xs text-muted">วิ่งล่าสุด · {thDate(last.started_at, true)}</p>
            <div className="mt-1 flex gap-6">
              <p className="font-display text-xl font-semibold">{km(last.distance_m)} <span className="text-[13px] font-normal text-muted">กม.</span></p>
              <p className="font-display text-xl font-semibold">{pace(last.moving_seconds / (Number(last.distance_m) / 1000))} <span className="text-[13px] font-normal text-muted">/กม.</span></p>
              <p className="font-display text-xl font-semibold">{duration(last.moving_seconds)}</p>
            </div>
          </div>
        </Link>
      )}
    </main>
  );
}

function canRunNow(e: { start_at: string; end_at: string; event_type: string; status: string }) {
  const now = Date.now();
  const early = e.event_type === "onsite" ? 2 * 3600e3 : 0;
  return ["published", "registration_closed", "ongoing"].includes(e.status) && now >= Date.parse(e.start_at) - early && now <= Date.parse(e.end_at);
}
