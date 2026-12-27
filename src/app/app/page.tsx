import { kickScheduler, kickStrava } from "@/lib/scheduler";
import { RaceFee } from "@/components/race-fee";
import { RunEventButton } from "@/components/run-event-button";
import { nowMs } from "@/lib/time";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { ACTIVE_STATUSES, activeSession, getProfile, homeRaces, isNewRace, myAppointments, myCrews, myRegistrations, mySessions, runnerStats, unreadCount } from "@/lib/db";
import { CrewAvatar } from "@/components/crew-avatar";
import { workoutLabel } from "@/lib/sports";
import { Avatar, Card, Empty } from "@/components/ui";
import { InstallBanner } from "@/components/install-banner";
import { duration, km, pace, thDate } from "@/lib/format";

export const metadata = { title: "หน้าหลัก" };

export default async function RunnerHome() {
  kickScheduler();
  const user = await requireUser();
  kickStrava({ id: user.id, role: user.role });
  const nowT = nowMs();
  const raceDay = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
  const [stats, regs, sessions, unread, active, appts, crews, near] = await Promise.all([
    runnerStats(user.id),
    myRegistrations(user.id),
    mySessions(user.id, 1),
    unreadCount(user.id),
    activeSession(user.id),
    myAppointments(user.id, new Date(nowT - 3 * 3600e3).toISOString(), new Date(nowT + 30 * 86400e3).toISOString()),
    myCrews(user.id),
    getProfile(user.id).then((p) => homeRaces(p?.city, nowT, 8)).catch(() => null),
  ]);
  // Runs I'm going to: ones I posted or joined.
  const going = appts.filter((a) => a.owner_id === user.id || a.my_invite?.status === "accepted");
  const crewName = new Map(crews.map((c) => [c.id, c.name]));
  const bkkKey = (ms: number) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 10);
  const week = Array.from({ length: 7 }, (_, i) => {
    const ms = nowT + i * 86400e3, key = bkkKey(ms);
    return { key, d: new Date(ms + 7 * 3600e3), runs: going.filter((a) => bkkKey(Date.parse(a.start_at)) === key) };
  });
  const dayHref = (a: (typeof going)[number]) => (a.crew_id ? `/app/crews/${a.crew_id}/day/${a.id}` : `/plan/${a.series_id ?? a.id}`);
  const last = sessions[0] ?? null;
  const list = regs.filter((r) => r.status === "registered" && ACTIVE_STATUSES.includes(r.event.status) && r.distance).slice(0, 5)
    .map((r) => ({ id: r.id, reg_no: r.reg_no, events: r.event, event_distances: r.distance!, race_results: r.result }));
  const days = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
  const maxDay = Math.max(...stats.week_days.map(Number), 1);
  const today = (new Date(nowMs() + 7 * 3600e3).getUTCDay() + 6) % 7;
  const resumeHref = active ? `/app/run?${active.registration_id ? `registration=${active.registration_id}` : active.group_id ? `group=${active.group_id}` : active.appointment_id ? `day=${active.appointment_id}` : "free=1"}` : null;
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

      <section aria-labelledby="cal-h" className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-4">
        <div className="flex items-center justify-between">
          <h2 id="cal-h" className="text-[15px] font-semibold">ตารางวิ่งของฉัน</h2>
          <Link href="/app/calendar" className="text-[13px] text-lime">ปฏิทิน ›</Link>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {week.map((w, i) => (
            <div key={w.key} className={`flex flex-col items-center gap-1 rounded-xl py-2 ${i === 0 ? "bg-lime text-ink" : w.runs.length ? "bg-lime-soft" : "bg-ink-2"}`}>
              <span className={`text-[11px] ${i === 0 ? "font-semibold" : "text-muted"}`}>{["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"][w.d.getUTCDay()]}</span>
              <span className="font-display text-lg font-semibold leading-none">{w.d.getUTCDate()}</span>
              <span className="flex h-1.5 gap-0.5">{w.runs.slice(0, 3).map((r) => <span key={r.id} className={`size-1.5 rounded-full ${i === 0 ? "bg-ink" : "bg-lime"}`} />)}</span>
            </div>
          ))}
        </div>
        {going.length === 0 ? (
          <p className="text-[13px] text-muted">ยังไม่ได้จอยวันวิ่งไหน · <Link href="/app/crews" className="text-lime">ดูตารางของแก๊ง</Link></p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {going.slice(0, 4).map((a) => (
              <li key={a.id}>
                <Link href={dayHref(a)} className="flex items-center gap-3 rounded-xl bg-ink-2 px-3 py-2.5">
                  <span className="w-14 shrink-0 text-center"><span className="block text-[11px] text-muted">{new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", weekday: "short", day: "numeric" }).format(new Date(a.start_at))}</span><span className="font-display font-semibold text-lime">{new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(a.start_at))}</span></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{a.title}</span><span className="block truncate text-xs text-muted">{[a.crew_id ? crewName.get(a.crew_id) : null, a.run_type ? workoutLabel("run", a.run_type) : null, a.target_m ? `${km(a.target_m, 1)} กม.` : null, a.target_pace ? `เพซ ${pace(a.target_pace)}` : null].filter(Boolean).join(" · ")}</span></span>
                  <span className="text-muted" aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="crew-h" className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 id="crew-h" className="text-[15px] font-semibold">แก๊งของฉัน</h2>
          <Link href="/app/crews" className="text-[13px] text-lime">ทั้งหมด ›</Link>
        </div>
        <div className="-mx-5 flex gap-3 overflow-x-auto px-5 pb-1">
          {crews.map((c) => (
            <Link key={c.id} href={`/app/crews/${c.id}`} className="flex w-20 shrink-0 flex-col items-center gap-1.5 text-center">
              <CrewAvatar name={c.name} url={c.photo_url} size={60} />
              <span className="line-clamp-2 text-xs leading-tight">{c.name}</span>
            </Link>
          ))}
          <Link href="/app/crews/new" className="flex w-20 shrink-0 flex-col items-center gap-1.5 text-center">
            <span className="flex size-[60px] items-center justify-center rounded-2xl border-2 border-dashed border-line-2 text-2xl text-muted">+</span>
            <span className="text-xs text-muted">สร้างแก๊ง</span>
          </Link>
        </div>
      </section>

      {near && near.races.length > 0 && (
        <section aria-labelledby="race-h" className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 id="race-h" className="flex items-center gap-2 text-[15px] font-semibold">{near.province ? `งานวิ่งใน${near.province}` : "งานวิ่งเร็ว ๆ นี้"}{near.fresh > 0 && <Link href="/races?new=1" className="rounded-full bg-lime px-2 py-0.5 text-[11px] font-bold text-ink">ใหม่ {near.fresh}</Link>}</h2>
            <Link href={near.provinceSlug ? `/races?province=${near.provinceSlug}` : "/races"} className="text-[13px] text-lime">ดูทั้งหมด ›</Link>
          </div>
          <ul className="-mx-5 flex gap-3 overflow-x-auto px-5 pb-1">
            {near.races.map((r) => (
              <li key={r.id} className="w-[200px] shrink-0">
                <a href={r.url} target="_blank" rel="noopener" className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-card">
                  <span className="relative block aspect-[16/9] bg-ink-2">
                    {r.image
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={r.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
                      : <span className="absolute inset-0 flex items-center justify-center text-xs text-muted">ไม่มีรูป</span>}
                    {isNewRace(r, nowT) && <span className="absolute right-2 top-2 rounded-lg bg-lime px-2 py-0.5 text-[11px] font-bold text-ink">ใหม่</span>}
                    <span className="absolute left-2 top-2 rounded-lg bg-ink/85 px-2 py-0.5 text-xs font-semibold text-lime">{raceDay.format(new Date(r.start_date + "T00:00:00Z"))}</span>
                  </span>
                  <span className="flex flex-1 flex-col gap-0.5 p-3">
                    <span className="line-clamp-2 text-sm font-semibold leading-snug">{r.title}</span>
                    <span className="line-clamp-1 text-xs text-muted">{[r.province, r.distances_km.length ? r.distances_km.map((k) => `${k}K`).join(" ") : r.distances].filter(Boolean).join(" · ")}</span>
                    <span className="mt-1 flex"><RaceFee small free={r.is_free} price={r.min_price} /></span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-muted">ข้อมูลจาก <a href="https://patrunning.com/" target="_blank" rel="noopener" className="underline">PATRUNNING.COM</a></p>
        </section>
      )}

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
              <RunEventButton registrationId={r.id} event={r.events} done={Boolean(res?.completed)} full />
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

