import { nowMs } from "@/lib/time";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getGroup, groupSummary, isGroupMember, listGroupPhotos } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { Alert, Avatar } from "@/components/ui";
import { duration, km, pace, thDate } from "@/lib/format";
import { InviteShare } from "./invite-share";
import { CameraIcon } from "@/components/icons";
import { absoluteUrl, qrSvg } from "@/lib/qr";
import { deleteGroupPhoto, leaveGroup } from "@/app/actions/social";
import { ConfirmButton } from "@/components/confirm-button";

export default async function GroupPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; sort?: string; photo?: string }> }) {
  const { id } = await params;
  const { created, sort = "time", photo } = await searchParams;
  const user = await requireUser(`/app/groups/${id}`);
  const g = await getGroup(id);
  if (!g) notFound();
  // Only members see the group; others join through the invite link.
  if (!(await isGroupMember(user.id, id))) redirect(`/g/${g.code}`);
  const [members, photos] = await Promise.all([groupSummary(id), listGroupPhotos(id)]);
  const finished = members.filter((m) => m.finished);
  const target = g.target_m ? g.target_m * 0.98 : 0;
  const ranked = [...finished].sort((a, b) => {
    if (sort === "dist") return Number(b.distance_m) - Number(a.distance_m);
    const ad = Number(a.distance_m) < target, bd = Number(b.distance_m) < target;
    if (ad !== bd) return ad ? 1 : -1;
    if (sort === "pace") return a.moving_seconds / Number(a.distance_m) - b.moving_seconds / Number(b.distance_m);
    return a.moving_seconds - b.moving_seconds;
  });
  const total = finished.reduce((a, m) => a + Number(m.distance_m), 0);
  const totalT = finished.reduce((a, m) => a + m.moving_seconds, 0);
  const started = Date.parse(g.start_at) <= nowMs() + 3600e3;
  const inviteUrl = await absoluteUrl(`/g/${g.code}`);
  const inviteSvg = started ? "" : await qrSvg(inviteUrl);
  const mySession = finished.find((m) => m.user_id === user.id)?.session_id;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-8">
      <PageHead title={g.name} back="/app/groups" sub={`${thDate(g.start_at, true)}${g.target_m ? ` · ${km(g.target_m, 1)} กม.` : ""} · ${g.mode === "same_place" ? "นัดวิ่งที่เดียวกัน" : "ต่างคนต่างวิ่ง"}`} />
      <div className="flex flex-col gap-4 px-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {g.photo_url && <img src={g.photo_url} alt={`รูปกลุ่ม ${g.name}`} className="aspect-[2/1] w-full rounded-2xl object-cover" />}
        {created && <Alert tone="ok">สร้างกลุ่มแล้ว ส่งลิงก์หรือรหัสด้านล่างให้เพื่อนได้เลย</Alert>}
        {g.meeting_point && <p className="text-sm text-soft">จุดนัด: {g.meeting_point}</p>}
        {!started && <InviteShare code={g.code} name={g.name} url={inviteUrl} svg={inviteSvg} />}

        {finished.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-line bg-card p-2.5"><p className="text-[11px] text-muted">วิ่งจบ</p><p className="font-display text-xl font-semibold">{finished.length}/{members.length} <span className="text-xs font-normal text-muted">คน</span></p></div>
              <div className="rounded-xl border border-line bg-card p-2.5"><p className="text-[11px] text-muted">ระยะรวมกลุ่ม</p><p className="font-display text-xl font-semibold">{km(total, 1)} <span className="text-xs font-normal text-muted">กม.</span></p></div>
              <div className="rounded-xl border border-line bg-card p-2.5"><p className="text-[11px] text-muted">เพซเฉลี่ยกลุ่ม</p><p className="font-display text-xl font-semibold">{pace(totalT / (total / 1000))}</p></div>
            </div>
            <nav aria-label="เรียงตาม" className="grid grid-cols-3 gap-1 rounded-xl bg-card p-1">
              {([["time", "เวลา"], ["pace", "เพซ"], ["dist", "ระยะ"]] as const).map(([k, l]) => <Link key={k} href={`/app/groups/${id}?sort=${k}`} className={`flex h-9 items-center justify-center rounded-lg text-[13px] ${sort === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{l}</Link>)}
            </nav>
            <ol className="flex flex-col gap-1.5">
              {ranked.map((m, i) => {
                const dnf = Number(m.distance_m) < target;
                return (
                  <li key={m.user_id} className={`grid grid-cols-[28px_1fr_auto] items-center gap-2.5 rounded-2xl border px-3 py-2.5 ${m.user_id === user.id ? "border-lime bg-lime-soft" : "border-line bg-card"}`}>
                    <span className={`font-display text-lg font-semibold ${i === 0 && !dnf ? "text-lime" : "text-muted"}`}>{dnf && sort !== "dist" ? "–" : i + 1}</span>
                    <span className="flex min-w-0 items-center gap-2"><Avatar url={m.avatar_url} name={m.display_name} size={30} /><span className="min-w-0"><span className="block truncate text-sm font-medium">{m.display_name}{dnf ? " · ไม่ครบระยะ" : ""}</span><span className="text-xs text-muted">{km(m.distance_m)} กม. · {pace(m.moving_seconds / (Number(m.distance_m) / 1000))} /กม.</span></span></span>
                    <span className="font-display font-semibold">{duration(m.moving_seconds)}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {(started || photos.length > 0) && (
          <section id="photos" aria-labelledby="photos-h" className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 id="photos-h" className="text-[15px] font-semibold">รูปกลุ่ม {photos.length ? `(${photos.length})` : ""}</h2>
              <Link href={`/app/groups/${id}/photo`} className="flex min-h-9 items-center gap-1.5 rounded-full bg-lime px-3.5 text-[13px] font-semibold text-ink"><CameraIcon size={16} />เพิ่มรูป + แท็กผลวิ่ง</Link>
            </div>
            {photo && <Alert tone="ok">บันทึกรูปแล้ว คนที่ถูกแท็กได้รับแจ้งเตือน</Alert>}
            {photos.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line-2 p-4 text-center text-[13px] text-muted">ถ่ายรูปรวมหลังวิ่งจบ แตะหน้าแต่ละคนเพื่อแท็ก ผลวิ่งของแต่ละคนจะขึ้นบนภาพ</p>
            ) : (
              <div className="flex flex-col gap-3">
                {photos.map((p) => {
                  const canDelete = p.by === user.id || g.owner_id === user.id || p.tagged.includes(user.id);
                  const names = p.tags.map((t) => members.find((m) => m.user_id === t.user_id)?.display_name).filter(Boolean);
                  return (
                    <figure key={p.id} className="overflow-hidden rounded-2xl border border-line bg-card">
                      <a href={p.url} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.url} alt={`รูปกลุ่ม${names.length ? ` มี ${names.join(", ")}` : ""}`} className="block w-full" loading="lazy" />
                      </a>
                      <figcaption className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs text-muted">
                        <span className="min-w-0 truncate">{names.length ? `แท็ก: ${names.join(", ")}` : "ไม่มีแท็ก"}</span>
                        {canDelete && (
                          <form action={deleteGroupPhoto}>
                            <input type="hidden" name="group_id" value={id} /><input type="hidden" name="photo_id" value={p.id} />
                            <ConfirmButton message="ลบรูปนี้ออกจากกลุ่ม?" className="shrink-0 text-[#ff8a8a]">ลบรูป</ConfirmButton>
                          </form>
                        )}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            )}
          </section>
        )}

        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-semibold">สมาชิก {members.length} คน</h2>
          <ul className="flex flex-col gap-1.5">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3 rounded-xl bg-ink-2 px-3 py-2.5">
                <Avatar url={m.avatar_url} name={m.display_name} size={36} />
                <span className="flex-1 text-sm font-medium">{m.display_name}{m.user_id === g.owner_id ? <span className="ml-1 text-xs text-muted">ผู้สร้างกลุ่ม</span> : null}</span>
                <span className={`text-xs ${m.finished ? "text-lime" : "text-muted"}`}>{m.finished ? "วิ่งจบแล้ว" : m.user_id === user.id ? "คุณ" : "เข้าร่วมแล้ว"}</span>
              </li>
            ))}
          </ul>
        </section>

        <p className="text-xs leading-relaxed text-muted">ถึงเวลาแล้วทุกคนกดเริ่มวิ่งในเครื่องตัวเอง ระบบจะรวมผลเข้ากลุ่มให้</p>
        <Link href={`/app/run?group=${id}`} className="flex min-h-14 items-center justify-center rounded-full bg-lime font-display text-lg font-semibold text-ink">เริ่มวิ่งกลุ่ม</Link>
        {mySession && <Link href={`/app/runs/${mySession}/share`} className="flex min-h-12 items-center justify-center rounded-full border border-lime font-semibold text-lime">แชร์สรุปกลุ่ม / บันทึกภาพ</Link>}
        {g.owner_id !== user.id && (
          <form action={leaveGroup} className="text-center">
            <input type="hidden" name="group_id" value={id} />
            <ConfirmButton message="ออกจากกลุ่มนี้?" className="text-sm text-[#ff8a8a]">ออกจากกลุ่ม</ConfirmButton>
          </form>
        )}
      </div>
    </main>
  );
}
