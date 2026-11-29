import type { Metadata } from "next";
import Link from "next/link";
import { nowMs } from "@/lib/time";
import { requireConfigured } from "@/lib/config-guard";
import { PublicHeader } from "@/components/public-header";
import { getPlan } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { km, pace } from "@/lib/format";
import { workoutLabel } from "@/lib/sports";
import { Alert, Avatar } from "@/components/ui";
import { ShareQr } from "@/components/share-qr";
import { absoluteUrl, qrSvg } from "@/lib/qr";
import { deleteAppointment, joinPlanAction, leavePlanAction } from "@/app/actions/social";
import { EditAppointment } from "./edit-form";
import { ConfirmButton } from "@/components/confirm-button";
import { isoToBangkokLocal } from "@/lib/format";
import { RepeatIcon, PinIcon } from "@/components/icons";

const REPEAT: Record<string, string> = { daily: "ตารางรายวัน", weekly: "ตารางรายสัปดาห์", monthly: "ตารางรายเดือน" };
const day = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
const time = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const p = await getPlan(id).catch(() => null);
  return { title: p ? `${p.title} · ตารางวิ่ง` : "ตารางวิ่ง", robots: { index: false } };
}

export default async function PlanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ joined?: string; left?: string; error?: string; edit?: string; scope?: string }> }) {
  requireConfigured();
  const { id } = await params;
  const sp = await searchParams;
  const [p, user] = await Promise.all([getPlan(id), getCurrentUser()]);
  if (!p) {
    return (
      <div className="theme-runner min-h-app"><PublicHeader />
        <main className="mx-auto max-w-md px-5 py-10"><p className="text-bad-dark">ไม่พบตารางนี้ อาจถูกลบไปแล้ว</p></main>
      </div>
    );
  }
  const url = await absoluteUrl(`/plan/${id}`);
  const svg = await qrSvg(url);
  const now = new Date(nowMs() - 3600e3).toISOString();
  const upcoming = p.items.filter((a) => a.start_at >= now);
  const isOwner = user?.id === p.ownerId;
  const joined = Boolean(user && p.invites.some((i) => i.user_id === user.id && i.status === "accepted"));
  const totalKm = upcoming.reduce((a, x) => a + (x.target_m ?? 0), 0);
  const isSeries = p.items.length > 1;
  const editing = isOwner && sp.edit ? p.items.find((a) => a.id === sp.edit) ?? null : null;
  const paceStr = (sec: number | null | undefined) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : "");

  return (
    <div className="theme-runner min-h-app">
      <PublicHeader />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-5 py-8">
        <header className="flex flex-col gap-2">
          <span className="flex w-fit items-center gap-1.5 rounded-full bg-lime-soft px-2.5 py-1 text-xs font-semibold text-lime"><RepeatIcon size={14} />{p.repeat ? REPEAT[p.repeat] : "นัดวิ่ง"}</span>
          <h1 className="font-display text-3xl font-semibold leading-tight">{p.title}</h1>
          <p className="flex items-center gap-2 text-sm text-muted">
            <Avatar url={p.owner?.avatar_url ?? null} name={p.owner?.display_name ?? "นักวิ่ง"} size={24} />
            โดย {p.owner?.display_name ?? "นักวิ่ง"} · เข้าร่วม {p.joined} คน
          </p>
          {p.location && <p className="flex items-center gap-1.5 text-sm text-soft"><PinIcon size={15} />{p.location}</p>}
        </header>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-line bg-card p-2.5"><p className="text-[11px] text-muted">วันวิ่งที่เหลือ</p><p className="font-display text-xl font-semibold">{upcoming.length}</p></div>
          <div className="rounded-xl border border-line bg-card p-2.5"><p className="text-[11px] text-muted">ระยะรวม</p><p className="font-display text-xl font-semibold">{km(totalKm, 0)} <span className="text-xs font-normal text-muted">กม.</span></p></div>
          <div className="rounded-xl border border-line bg-card p-2.5"><p className="text-[11px] text-muted">ช่วงวันที่</p><p className="text-[13px] font-semibold leading-tight">{day(p.items[0].start_at)}<br />– {day(p.items[p.items.length - 1].start_at)}</p></div>
        </div>

        {sp.joined && <Alert tone="ok">เข้าร่วมแล้ว ตารางนี้อยู่ในปฏิทินของคุณ และจะเตือนก่อนทุกวันวิ่ง</Alert>}
        {sp.left && <Alert tone="info">ออกจากตารางนี้แล้ว</Alert>}
        {sp.error && <Alert tone="bad">{sp.error}</Alert>}

        {editing && (
          <EditAppointment
            shareId={id} isSeries={isSeries} initialScope={sp.scope === "series" ? "series" : "one"}
            laterCount={p.items.filter((x) => x.start_at >= editing.start_at).length}
            appt={{
              id: editing.id, title: editing.title, location: editing.location, start_local: isoToBangkokLocal(editing.start_at), time: time(editing.start_at),
              run_type: editing.run_type ?? null, km: editing.target_m ? String(editing.target_m / 1000) : "", pace: paceStr(editing.target_pace), dayLabel: day(editing.start_at),
            }}
          />
        )}
        {isOwner ? (
          <div className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-3">
            <p className="text-xs text-muted">{isSeries ? "ตาราง" : "นัด"}ของคุณ · แก้หรือลบได้ คนที่เข้าร่วมจะได้รับแจ้ง</p>
            <div className="grid grid-cols-2 gap-2">
              {upcoming[0] ? (
                <Link href={`/plan/${id}?edit=${upcoming[0].id}&scope=series`} className="flex min-h-11 items-center justify-center rounded-full bg-lime text-sm font-semibold text-ink">แก้ไข{isSeries ? "ทั้งตาราง" : "นัด"}</Link>
              ) : <span />}
              <form action={deleteAppointment}>
                <input type="hidden" name="id" value={(upcoming[0] ?? p.items[0]).id} />
                <input type="hidden" name="scope" value="series" />
                <input type="hidden" name="back" value="/app/calendar" />
                <ConfirmButton message={isSeries ? `ลบวันวิ่งที่เหลือทั้งหมด ${upcoming.length} วัน? คนที่เข้าร่วมจะได้รับแจ้ง` : "ลบนัดนี้? คนที่เข้าร่วมจะได้รับแจ้ง"} className="flex min-h-11 w-full items-center justify-center rounded-full border border-[#ff8a8a]/50 text-sm text-[#ff8a8a]">ลบ{isSeries ? "ทั้งตาราง" : "นัด"}</ConfirmButton>
              </form>
            </div>
          </div>
        ) : !user ? (
          <Link href={`/login?next=/plan/${id}`} className="flex min-h-14 items-center justify-center rounded-full bg-lime font-display text-lg font-semibold text-ink">เข้าสู่ระบบเพื่อเข้าร่วม</Link>
        ) : joined ? (
          <form action={leavePlanAction} className="flex flex-col gap-2">
            <input type="hidden" name="id" value={id} />
            <Link href="/app/calendar" className="flex min-h-14 items-center justify-center rounded-full bg-lime font-display text-lg font-semibold text-ink">ดูในปฏิทินของฉัน</Link>
            <button className="text-sm text-[#ff8a8a]">ออกจากตารางนี้</button>
          </form>
        ) : upcoming.length ? (
          <form action={joinPlanAction}>
            <input type="hidden" name="id" value={id} />
            <button className="flex min-h-14 w-full items-center justify-center rounded-full bg-lime font-display text-lg font-semibold text-ink">เข้าร่วม {upcoming.length} วันวิ่ง</button>
          </form>
        ) : null}

        <section aria-labelledby="days-h" className="flex flex-col gap-1.5">
          <h2 id="days-h" className="text-[15px] font-semibold">ตารางวิ่ง</h2>
          <ol className="overflow-hidden rounded-2xl border border-line">
            {p.items.map((a) => {
              const past = a.start_at < now;
              return (
                <li key={a.id} className={`grid grid-cols-[88px_1fr_auto] items-center gap-2 border-b border-line px-3.5 py-2.5 last:border-b-0 ${past ? "opacity-45" : "bg-card"}`}>
                  <span><span className="block text-sm font-semibold">{day(a.start_at)}</span><span className="text-xs text-muted">{time(a.start_at)} น.</span></span>
                  <span className="min-w-0 text-sm">{a.run_type ? workoutLabel("run", a.run_type) : "วิ่ง"}{a.location && a.location !== p.location && <span className="flex items-center gap-1 truncate text-xs text-muted"><PinIcon size={12} />{a.location}</span>}</span>
                  <span className="text-right"><span className="block font-display font-semibold">{a.target_m ? `${km(a.target_m, 1)} กม.` : "–"}</span><span className="text-xs text-muted">{a.target_pace ? `${pace(a.target_pace)} /กม.` : ""}</span></span>
                  {isOwner && !past && isSeries && (
                    <span className="col-span-3 -mt-1 flex justify-end gap-4 text-xs">
                      <Link href={`/plan/${id}?edit=${a.id}`} className="font-semibold text-lime">แก้ไขวันนี้</Link>
                      <form action={deleteAppointment}>
                        <input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={`/plan/${id}`} />
                        <ConfirmButton message={`ลบวันวิ่ง ${day(a.start_at)}?`} className="text-[#ff8a8a]">ลบวันนี้</ConfirmButton>
                      </form>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="share-h" className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
          <h2 id="share-h" className="font-semibold">แชร์ตารางนี้</h2>
          <ShareQr url={url} title={p.title} text={`ชวนวิ่งตามตาราง "${p.title}" (${upcoming.length} วัน) กดเข้าร่วมได้ที่ Wing`} svg={svg} fileName={`plan-${id.slice(0, 6)}`} />
          <p className="text-xs text-muted">ใครมีลิงก์นี้ก็ดูตารางได้ การเข้าร่วมต้องเข้าสู่ระบบ Wing</p>
        </section>
      </main>
    </div>
  );
}
