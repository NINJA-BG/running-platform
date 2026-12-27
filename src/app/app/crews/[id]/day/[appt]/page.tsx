import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canManage, crewMembership, dayResults, getCrew, listGroupPhotos } from "@/lib/db";
import { duration, km, pace } from "@/lib/format";
import { nowMs } from "@/lib/time";
import { workoutLabel } from "@/lib/sports";
import { PageHead } from "@/components/page-head";
import { Alert, Avatar } from "@/components/ui";
import { ShareQr } from "@/components/share-qr";
import { CameraIcon, PinIcon } from "@/components/icons";
import { absoluteUrl, qrSvg } from "@/lib/qr";
import { deleteGroupPhoto } from "@/app/actions/social";
import { toggleDayAction } from "@/app/actions/crews";
import { ConfirmButton } from "@/components/confirm-button";

export const metadata = { title: "วันวิ่งของแก๊ง" };

const when = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

export default async function CrewDay({ params, searchParams }: { params: Promise<{ id: string; appt: string }>; searchParams: Promise<{ photo?: string; error?: string }> }) {
  const { id, appt } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/app/crews/${id}/day/${appt}`);
  const [crew, r, me, photos] = await Promise.all([getCrew(id), dayResults(appt), crewMembership(id, user.id), listGroupPhotos(appt)]);
  if (!crew || !r || r.day.crew_id !== id) notFound();
  const d = r.day;
  const now = nowMs();
  const started = Date.parse(d.start_at) <= now;
  const signed = r.rows.filter((x) => x.signedUp);
  const finished = signed.filter((x) => x.session);
  const mine = signed.some((x) => x.user_id === user.id);
  const inDay = r.rows.some((x) => x.user_id === user.id);
  const myRun = r.rows.find((x) => x.user_id === user.id)?.session ?? null;
  const total = finished.reduce((a, x) => a + x.session!.distance_m, 0);
  const shareId = d.series_id ?? d.id;
  const url = await absoluteUrl(`/plan/${shareId}`);
  const svg = await qrSvg(url);

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-12">
      <PageHead title={crew.name} back={`/app/crews/${id}`} />
      <header className="flex flex-col gap-1.5 px-5">
        <p className="text-sm font-semibold text-lime">{when(d.start_at)} น.</p>
        <h1 className="font-display text-2xl font-semibold leading-tight">{d.title}</h1>
        <p className="text-sm text-soft">{[d.run_type ? workoutLabel("run", d.run_type) : null, d.target_m ? `${km(d.target_m, 1)} กม.` : null, d.target_pace ? `เพซ ${pace(d.target_pace)}` : null].filter(Boolean).join(" · ")}</p>
        {d.location && <p className="flex items-center gap-1.5 text-sm text-muted"><PinIcon size={15} />{d.location}</p>}
      </header>
      {sp.photo && <div className="px-5"><Alert tone="ok">บันทึกรูปแล้ว คนที่ถูกแท็กได้รับแจ้งเตือน</Alert></div>}
      {sp.error && <div className="px-5"><Alert tone="bad">{sp.error}</Alert></div>}

      <div className="grid grid-cols-3 gap-2 px-5">
        <div className="rounded-xl border border-line bg-card p-2.5"><p className="text-[11px] text-muted">จอย</p><p className="font-display text-xl font-semibold">{signed.length}</p></div>
        <div className="rounded-xl border border-line bg-card p-2.5"><p className="text-[11px] text-muted">วิ่งแล้ว</p><p className="font-display text-xl font-semibold">{finished.length}</p></div>
        <div className="rounded-xl border border-line bg-card p-2.5"><p className="text-[11px] text-muted">ระยะรวม</p><p className="font-display text-xl font-semibold">{km(total, 1)} <span className="text-xs font-normal text-muted">กม.</span></p></div>
      </div>

      {me?.status === "active" && (
        <div className="grid grid-cols-2 gap-2 px-5">
          {mine && Date.parse(d.start_at) - 3 * 3600e3 <= now && now <= Date.parse(d.start_at) + 10 * 3600e3 ? (
            <Link href={`/app/run?day=${d.id}`} className="col-span-2 flex min-h-13 items-center justify-center rounded-full bg-lime font-display text-lg font-semibold text-ink">▶ เริ่มวิ่งนัดนี้</Link>
          ) : !started ? (
            <form action={toggleDayAction} className="col-span-2">
              <input type="hidden" name="appt" value={d.id} /><input type="hidden" name="crew" value={id} /><input type="hidden" name="going" value={mine ? "0" : "1"} /><input type="hidden" name="back" value={`/app/crews/${id}/day/${d.id}`} />
              <button className={`min-h-13 w-full rounded-full font-display text-lg font-semibold ${mine ? "border border-lime text-lime" : "bg-lime text-ink"}`}>{mine ? "✓ จอยแล้ว (กดเพื่อยกเลิก)" : "จอยวันนี้"}</button>
            </form>
          ) : null}
        </div>
      )}

      <section aria-labelledby="res-h" className="flex flex-col gap-2 px-5">
        <h2 id="res-h" className="text-[15px] font-semibold">{started ? "ผลวิ่งของแต่ละคน" : "คนที่จอย"}</h2>
        <ol className="overflow-hidden rounded-2xl border border-line">
          {signed.length === 0 && <li className="p-4 text-center text-sm text-muted">ยังไม่มีคนจอย</li>}
          {signed.map((x, i) => (
            <li key={x.user_id} className="flex items-center gap-3 border-b border-line bg-card px-3.5 py-2.5 last:border-b-0">
              <span className={`w-5 text-center font-display font-semibold ${x.session && i < 3 ? "text-lime" : "text-muted"}`}>{x.session ? i + 1 : "–"}</span>
              <Avatar url={x.profile?.avatar_url ?? null} name={x.profile?.display_name ?? "?"} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{x.profile?.display_name ?? "นักวิ่ง"}{x.host ? " · ผู้นัด" : ""}</span>
                <span className="text-xs text-muted">{x.session ? `${duration(x.session.seconds)} · เพซ ${pace(x.session.seconds / Math.max(x.session.distance_m / 1000, 0.001))}` : started ? "ยังไม่มีผลวิ่ง" : "จอยแล้ว"}</span>
              </span>
              {x.session && (
                x.user_id === user.id
                  ? <Link href={`/app/runs/${x.session.id}`} className="text-right font-display text-lg font-semibold text-lime">{km(x.session.distance_m)}<span className="ml-0.5 text-xs font-normal text-muted">กม.</span></Link>
                  : <span className="text-right font-display text-lg font-semibold">{km(x.session.distance_m)}<span className="ml-0.5 text-xs font-normal text-muted">กม.</span></span>
              )}
            </li>
          ))}
        </ol>
        {started && <p className="text-xs text-muted">นับการวิ่งที่กด “เริ่มวิ่งนัดนี้” หรือการวิ่งที่เริ่มในช่วง 2 ชม.ก่อนถึง 8 ชม.หลังเวลานัด (รวมที่ดึงมาจาก Strava)</p>}
      </section>

      {started && inDay && (
        <section id="photos" aria-labelledby="ph-h" className="flex flex-col gap-2 px-5">
          <div className="flex items-center justify-between">
            <h2 id="ph-h" className="text-[15px] font-semibold">รูปหมู่ {photos.length ? `(${photos.length})` : ""}</h2>
            <Link href={`/app/crews/${id}/day/${d.id}/photo`} className="flex min-h-9 items-center gap-1.5 rounded-full bg-lime px-3.5 text-[13px] font-semibold text-ink"><CameraIcon size={16} />เพิ่มรูป + แท็กผลวิ่ง</Link>
          </div>
          {photos.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line-2 p-4 text-center text-[13px] text-muted">ถ่ายรูปหมู่หลังวิ่ง แตะหน้าแต่ละคนเพื่อแท็ก ผลวิ่งของแต่ละคนจะขึ้นบนภาพ</p>
          ) : photos.map((p) => (
            <figure key={p.id} className="overflow-hidden rounded-2xl border border-line bg-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <a href={p.url} target="_blank" rel="noopener noreferrer"><img src={p.url} alt="รูปหมู่พร้อมผลวิ่ง" className="block w-full" loading="lazy" /></a>
              <figcaption className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs text-muted">
                <span>{p.tags.length ? `แท็ก ${p.tags.length} คน` : "ไม่มีแท็ก"}</span>
                {(p.by === user.id || d.owner_id === user.id || p.tagged.includes(user.id) || canManage(me)) && (
                  <form action={deleteGroupPhoto}><input type="hidden" name="group_id" value={d.id} /><input type="hidden" name="photo_id" value={p.id} /><input type="hidden" name="back" value={`/app/crews/${id}/day/${d.id}#photos`} />
                    <ConfirmButton message="ลบรูปนี้?" className="text-[#ff8a8a]">ลบรูป</ConfirmButton>
                  </form>
                )}
              </figcaption>
            </figure>
          ))}
        </section>
      )}

      {started && (
        <section aria-labelledby="img-h" className="mx-5 flex flex-col gap-2 rounded-2xl border border-lime/40 bg-card p-4">
          <h2 id="img-h" className="font-semibold">ภาพรวมแก๊งวันนี้</h2>
          <p className="text-sm text-muted">ภาพแชร์พร้อมโลโก้ {crew.name} · แผนที่และเส้นทางของคุณ · อันดับระยะของทุกคน</p>
          {myRun
            ? <Link href={`/app/runs/${myRun.id}/share?day=${d.id}`} className="flex min-h-12 items-center justify-center rounded-full bg-lime font-semibold text-ink">สร้างภาพแชร์ของแก๊ง</Link>
            : <p className="text-sm">บันทึกการวิ่งของคุณในวันนี้ก่อน แล้วสร้างภาพแชร์ของแก๊งได้</p>}
        </section>
      )}

      <section aria-labelledby="sh-h" className="mx-5 flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
        <h2 id="sh-h" className="font-semibold">แชร์วันวิ่งนี้</h2>
        <ShareQr url={url} title={d.title} text={`${crew.name} ชวนวิ่ง "${d.title}" ${when(d.start_at)} น. กดจอยได้ที่ Wing`} svg={svg} fileName={`crew-day-${d.id.slice(0, 6)}`} />
      </section>
    </main>
  );
}
