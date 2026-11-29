import { workoutLabel } from "@/lib/sports";
import { kickScheduler } from "@/lib/scheduler";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { followLists, myAppointments, myGroups, myRegistrations } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { bangkokDateKey, km, pace, thTime } from "@/lib/format";
import { NewAppointment } from "./new-appointment";
import { respondInvite, deleteAppointment } from "@/app/actions/social";
import { ConfirmButton } from "@/components/confirm-button";

const plan = (a: { run_type?: string | null }) => (a.run_type ? workoutLabel("run", a.run_type) ?? "นัดวิ่ง" : "นัดวิ่ง");
const REPEAT_LABEL: Record<string, string> = { daily: "ทุกวัน", weekly: "ทุกสัปดาห์", monthly: "ทุกเดือน" };

export const metadata = { title: "ปฏิทินนัดวิ่ง" };

type Item = { key: string; time: string; title: string; meta: string; kind: "appt" | "event" | "group"; href?: string; inviteId?: string; inviteStatus?: string; ownId?: string; series?: string | null; share?: string };
const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

export default async function Calendar({ searchParams }: { searchParams: Promise<{ m?: string; d?: string; new?: string }> }) {
  kickScheduler();
  const sp = await searchParams;
  const user = await requireUser("/app/calendar");
  const today = bangkokDateKey(new Date());
  const month = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : today.slice(0, 7);
  const sel = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? "") ? sp.d! : month === today.slice(0, 7) ? today : `${month}-01`;
  const [y, mo] = month.split("-").map(Number);
  const from = new Date(Date.UTC(y, mo - 1, 1) - 7 * 3600e3).toISOString();
  const to = new Date(Date.UTC(y, mo, 1) - 7 * 3600e3).toISOString();

  const [appts, regsAll, groupsAll, fl] = await Promise.all([
    myAppointments(user.id, from, to), myRegistrations(user.id), myGroups(user.id), followLists(user.id),
  ]);

  const items: Item[] = [];
  for (const a of appts) {
    if (a.owner_id === user.id) {
      const inv = a.invites;
      items.push({ key: bangkokDateKey(a.start_at), time: thTime(a.start_at), title: a.title, kind: "appt", ownId: a.id, share: a.series_id ?? a.id, series: a.series_id ? `${REPEAT_LABEL[a.repeat ?? "weekly"]} · ครั้งที่ ${a.occurrence}/${a.occurrences}` : null,
        meta: `${plan(a)}${a.target_m ? ` · ${km(a.target_m, 1)} กม.` : ""}${a.target_pace ? ` · เพซ ${pace(a.target_pace)}` : ""}${a.location ? ` · ${a.location}` : ""} · ${a.visibility === "public" ? "สาธารณะ" : "เฉพาะเพื่อน"}${inv.length ? ` · ชวน ${inv.length} คน (ตอบรับ ${inv.filter((i) => i.status === "accepted").length})` : ""}` });
    } else if (a.my_invite) {
      items.push({ key: bangkokDateKey(a.start_at), time: thTime(a.start_at), title: a.title, kind: "appt", inviteId: a.id, inviteStatus: a.my_invite.status, series: a.series_id ? `${REPEAT_LABEL[a.repeat ?? "weekly"]} · ครั้งที่ ${a.occurrence}/${a.occurrences}` : null,
        meta: `${a.owner?.display_name ?? "เพื่อน"}ชวน · ${plan(a)}${a.target_m ? ` · ${km(a.target_m, 1)} กม.` : ""}${a.target_pace ? ` · เพซ ${pace(a.target_pace)}` : ""}${a.location ? ` · ${a.location}` : ""}` });
    }
  }
  for (const r of regsAll.filter((x) => x.status === "registered" && x.event.end_at >= from && x.event.start_at < to)) {
    const label = r.distance?.label ?? "";
    items.push({ key: bangkokDateKey(r.event.start_at), time: thTime(r.event.start_at), title: r.event.name, kind: "event", href: `/events/${r.event.id}`, meta: `เริ่มงาน · ${label}` });
    if (r.event.event_type === "virtual" && bangkokDateKey(r.event.end_at) !== bangkokDateKey(r.event.start_at)) {
      items.push({ key: bangkokDateKey(r.event.end_at), time: thTime(r.event.end_at), title: `ปิดส่งผล ${r.event.name}`, kind: "event", href: `/app/run?registration=${r.id}`, meta: label });
    }
  }
  for (const g of groupsAll.filter((x) => x.start_at >= from && x.start_at < to)) {
    items.push({ key: bangkokDateKey(g.start_at), time: thTime(g.start_at), title: g.name, kind: "group", href: `/app/groups/${g.id}`, meta: `วิ่งกลุ่ม${g.target_m ? ` · ${km(g.target_m, 1)} กม.` : ""}${g.meeting_point ? ` · ${g.meeting_point}` : ""}` });
  }
  const mutual = fl.friends.map((p) => ({ user_id: p.id, display_name: p.display_name }));

  const first = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay();
  const lead = (first + 6) % 7;
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const prev = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  const list = items.filter((i) => i.key === sel).sort((a, b) => a.time.localeCompare(b.time));
  const [sy, sm, sd] = sel.split("-").map(Number);
  const selLabel = new Intl.DateTimeFormat("th-TH", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(sy, sm - 1, sd)));

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 pb-6">
      <PageHead title="ปฏิทินนัดวิ่ง" back="/app" />
      <div className="flex flex-col gap-3 px-5">
        <div className="flex items-center justify-between">
          <Link href={`/app/calendar?m=${prev}`} aria-label="เดือนก่อน" className="flex size-10 items-center justify-center rounded-full border border-line">‹</Link>
          <span className="font-display text-xl font-semibold">{MONTHS[mo - 1]} {y + 543}</span>
          <Link href={`/app/calendar?m=${next}`} aria-label="เดือนถัดไป" className="flex size-10 items-center justify-center rounded-full border border-line">›</Link>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">{["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"].map((d) => <span key={d}>{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <span key={i} />;
            const key = `${month}-${String(d).padStart(2, "0")}`;
            const its = items.filter((x) => x.key === key);
            const on = key === sel, isToday = key === today;
            const dot = its.length ? (its.every((x) => x.kind === "event") ? "#7fb2ff" : "#c6f432") : "transparent";
            return (
              <Link key={i} href={`/app/calendar?m=${month}&d=${key}`} aria-label={`${d} ${MONTHS[mo - 1]}${its.length ? ` มี ${its.length} รายการ` : ""}`} aria-current={on ? "date" : undefined}
                className={`flex h-12 flex-col items-center justify-center gap-1 rounded-xl border font-display text-[15px] ${on ? "border-transparent bg-lime font-bold text-ink" : isToday ? "border-lime bg-ink-2 font-bold" : "border-transparent bg-ink-2"}`}>
                <span>{d}</span><span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: on && its.length ? "#0b0d0c" : dot }} />
              </Link>
            );
          })}
        </div>
        <div className="flex gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-lime" />นัดวิ่ง / กลุ่ม</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#7fb2ff]" />งานที่สมัคร</span>
        </div>

        <h2 className="mt-1 text-[15px] font-semibold">{sel === today ? "วันนี้ · " : ""}{selLabel}</h2>
        {list.length === 0 ? <p className="rounded-xl border border-dashed border-line-2 p-4 text-center text-[13px] text-muted">วันนี้ว่าง</p> : list.map((it, i) => (
          <div key={i} className="flex flex-col gap-1.5 rounded-2xl border border-l-4 border-line bg-card px-3.5 py-3" style={{ borderLeftColor: it.kind === "event" ? "#7fb2ff" : "#c6f432" }}>
            <div className="flex justify-between gap-2">{it.href ? <Link href={it.href} className="font-semibold">{it.title}</Link> : <span className="font-semibold">{it.title}</span>}<span className="font-display" style={{ color: it.kind === "event" ? "#7fb2ff" : "#c6f432" }}>{it.time}</span></div>
            {it.series && <span className="w-fit rounded-full bg-lime-soft px-2 py-0.5 text-[11px] font-semibold text-lime">↻ {it.series}</span>}
            <span className="text-[13px] text-muted">{it.meta}</span>
            {it.inviteId && (
              it.inviteStatus === "invited" ? (
                <div className="flex gap-2">
                  {(["accepted", "declined"] as const).map((s) => (
                    <form key={s} action={respondInvite}>
                      <input type="hidden" name="appointment_id" value={it.inviteId} /><input type="hidden" name="status" value={s} /><input type="hidden" name="back" value={`/app/calendar?m=${month}&d=${sel}`} />
                      <button className={`h-9 rounded-full px-3.5 text-[13px] font-semibold ${s === "accepted" ? "bg-lime text-ink" : "border border-line-2"}`}>{s === "accepted" ? "ไปด้วย" : "ไม่สะดวก"}</button>
                    </form>
                  ))}
                </div>
              ) : <span className="text-xs text-lime">{it.inviteStatus === "accepted" ? "ตอบรับแล้ว" : "ตอบว่าไม่สะดวก"}{it.series ? " (ใช้กับครั้งถัดไปในชุดด้วย)" : ""}</span>
            )}
            {it.ownId && (
              <div className="flex flex-wrap items-center gap-4">
                {it.share && <Link href={`/plan/${it.share}?edit=${it.ownId}`} className="text-xs font-semibold text-lime">แก้ไข</Link>}
                {it.share && <Link href={`/plan/${it.share}`} className="text-xs font-semibold text-lime">{it.series ? "แชร์ตาราง" : "แชร์นัด"}</Link>}
                <form action={deleteAppointment}><input type="hidden" name="id" value={it.ownId} /><ConfirmButton message="ลบนัดนี้? เพื่อนที่ชวนไว้จะไม่เห็นนัดนี้อีก" className="text-xs text-[#ff8a8a]">{it.series ? "ลบเฉพาะนัดนี้" : "ลบนัด"}</ConfirmButton></form>
                {it.series && <form action={deleteAppointment}><input type="hidden" name="id" value={it.ownId} /><input type="hidden" name="scope" value="series" /><ConfirmButton message="ลบนัดนี้และนัดถัดไปทั้งหมดในชุด?" className="text-xs text-[#ff8a8a]">ลบนัดนี้และครั้งถัดไปทั้งหมด</ConfirmButton></form>}
              </div>
            )}
          </div>
        ))}

        <NewAppointment defaultStart={`${sel}T06:00`} friends={mutual} openInitially={sp.new === "1" || sp.new === "public"} defaultPublic={sp.new === "public"} />

        <div className="flex flex-col gap-2 rounded-2xl bg-ink-2 p-3.5">
          <span className="text-[13px] font-semibold">ให้เพื่อนติดตามนัดวิ่งของคุณ</span>
          <span className="text-xs leading-relaxed text-muted">นัดที่ตั้งเป็น &quot;สาธารณะ&quot; จะขึ้นในหน้าเว็บของคุณ เพื่อนเปิดลิงก์แล้วกดติดตามได้</span>
          <div className="grid grid-cols-2 gap-2">
            {user.profile.username ? <Link href={`/u/${user.profile.username}`} className="flex h-10 items-center justify-center rounded-full border border-lime text-[13px] font-semibold text-lime">ดูหน้าเว็บของฉัน</Link> : <Link href="/app/me" className="flex h-10 items-center justify-center rounded-full border border-lime text-[13px] text-lime">ตั้งชื่อผู้ใช้ก่อน</Link>}
            <a href="/api/calendar.ics" className="flex h-10 items-center justify-center rounded-full border border-line-2 text-[13px]">เพิ่มลงปฏิทินมือถือ</a>
          </div>
        </div>
      </div>
    </main>
  );
}

