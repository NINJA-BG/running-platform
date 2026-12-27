import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canManage, crewDays, crewMembers, crewMembership, daySignups, getCrew, profileMap } from "@/lib/db";
import { km, pace } from "@/lib/format";
import { nowMs } from "@/lib/time";
import { workoutLabel } from "@/lib/sports";
import { PageHead } from "@/components/page-head";
import { Alert, Avatar } from "@/components/ui";
import { CrewAvatar } from "@/components/crew-avatar";
import { ShareQr } from "@/components/share-qr";
import { ConfirmButton } from "@/components/confirm-button";
import { PinIcon, UsersIcon } from "@/components/icons";
import { absoluteUrl, qrSvg } from "@/lib/qr";
import { NewAppointment } from "@/app/app/calendar/new-appointment";
import { deleteCrewAction, joinCrewAction, leaveCrewAction, memberAction, toggleDayAction, updateCrewAction } from "@/app/actions/crews";
import { CrewForm } from "../crew-form";

export const metadata = { title: "แก๊งวิ่ง" };

const dayTxt = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
const timeTxt = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

export default async function CrewPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; created?: string; joined?: string; pending?: string; error?: string; ok?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/app/crews/${id}`);
  const crew = await getCrew(id);
  if (!crew) notFound();
  const now = nowMs();
  const [me, members, upcoming, past] = await Promise.all([
    crewMembership(id, user.id),
    crewMembers(id),
    crewDays(id, new Date(now - 3 * 3600e3).toISOString(), new Date(now + 90 * 86400e3).toISOString()),
    crewDays(id, new Date(now - 45 * 86400e3).toISOString(), new Date(now - 3 * 3600e3).toISOString()),
  ]);
  const active = me?.status === "active";
  // A private crew shows nothing to people who weren't invited (the invite link is /c/{code}).
  if (crew.visibility === "private" && !me && user.role !== "admin") {
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-4 pb-12">
        <PageHead title="แก๊งวิ่ง" back="/app/crews" />
        <div className="mx-5 flex flex-col items-center gap-3 rounded-2xl border border-line bg-card px-5 py-10 text-center">
          <CrewAvatar name={crew.name} url={crew.photo_url} size={64} />
          <h1 className="font-display text-xl font-semibold">{crew.name}</h1>
          <p className="text-sm text-muted">แก๊งนี้เป็นแบบเฉพาะคนที่เชิญ ขอลิงก์หรือ QR เชิญจากสมาชิกในแก๊งเพื่อเข้าร่วม</p>
        </div>
      </main>
    );
  }
  const manager = canManage(me);
  const tab = sp.tab === "members" ? "members" : sp.tab === "settings" && manager ? "settings" : "schedule";
  const signups = await daySignups(upcoming.map((d) => d.id));
  const people = await profileMap([...new Set([...signups.values()].flat())]);
  const shareUrl = await absoluteUrl(`/c/${crew.code}`);
  const svg = await qrSvg(shareUrl);
  const pending = members.filter((m) => m.status === "pending");
  const today = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-12">
      <PageHead title="แก๊งวิ่ง" back="/app/crews" />
      <header className="flex items-center gap-4 px-5">
        <CrewAvatar name={crew.name} url={crew.photo_url} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-semibold leading-tight">{crew.name}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><UsersIcon size={15} />{crew.members} คน · {crew.visibility === "private" ? "เฉพาะคนที่เชิญ" : "สาธารณะ"} · {crew.join_mode === "open" ? "จอยได้ทันที" : "ต้องขออนุมัติ"}</p>
        </div>
      </header>
      {crew.description && <p className="whitespace-pre-line px-5 text-sm text-soft">{crew.description}</p>}

      <div className="flex flex-col gap-2 px-5">
        {sp.created && <Alert tone="ok">สร้างแก๊งแล้ว ลงตารางวิ่ง แล้วแชร์ลิงก์ให้เพื่อนกดจอย</Alert>}
        {sp.joined && <Alert tone="ok">เข้าแก๊งแล้ว กดจอยวันที่อยากวิ่งด้านล่าง</Alert>}
        {sp.pending && <Alert tone="info">ส่งคำขอเข้าแก๊งแล้ว รอหัวแก๊งอนุมัติ</Alert>}
        {sp.error && <Alert tone="bad">{sp.error}</Alert>}
        {!me && (
          <form action={joinCrewAction}>
            <input type="hidden" name="id" value={id} />
            <button className="min-h-13 w-full rounded-full bg-lime font-display text-lg font-semibold text-ink">{crew.join_mode === "open" ? "เข้าแก๊ง" : "ขอเข้าแก๊ง"}</button>
          </form>
        )}
        {me?.status === "pending" && <Alert tone="info">รอหัวแก๊งอนุมัติคำขอของคุณ</Alert>}
      </div>

      <nav aria-label="เมนูแก๊ง" className="mx-5 grid grid-flow-col gap-1 rounded-xl bg-card p-1">
        {([["schedule", "ตารางวิ่ง"], ["members", `สมาชิก${pending.length && manager ? ` (${pending.length})` : ""}`], ...(manager ? [["settings", "ตั้งค่า"]] : [])] as [string, string][]).map(([k, l]) => (
          <Link key={k} href={`/app/crews/${id}?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`flex h-10 items-center justify-center rounded-lg text-[13px] ${tab === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{l}</Link>
        ))}
      </nav>

      {tab === "schedule" && (
        <div className="flex flex-col gap-4 px-5">
          {manager && <NewAppointment defaultStart={`${today}T06:00`} friends={[]} openInitially={false} crewId={id} crewName={crew.name} />}
          <section aria-labelledby="up-h" className="flex flex-col gap-2">
            <h2 id="up-h" className="text-[15px] font-semibold">วันวิ่งที่จะถึง</h2>
            {upcoming.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line-2 p-5 text-center text-sm text-muted">{manager ? "ยังไม่มีตาราง กด “ลงตารางวิ่งให้แก๊ง” ด้านบน" : "แก๊งยังไม่ได้ลงตารางวิ่ง"}</p>
            ) : upcoming.map((d) => {
              const going = signups.get(d.id) ?? [];
              const mine = going.includes(user.id);
              const started = Date.parse(d.start_at) <= now;
              return (
                <article key={d.id} className={`flex flex-col gap-2.5 rounded-2xl border bg-card p-4 ${mine ? "border-lime" : "border-line"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-lime">{dayTxt(d.start_at)} · {timeTxt(d.start_at)} น.</p>
                      <p className="truncate font-semibold">{d.title}</p>
                    </div>
                    <Link href={`/app/crews/${id}/day/${d.id}`} className="shrink-0 text-xs text-muted">รายละเอียด ›</Link>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-ink-2 py-2"><p className="text-[11px] text-muted">ประเภท</p><p className="text-sm font-semibold">{d.run_type ? workoutLabel("run", d.run_type) : "วิ่ง"}</p></div>
                    <div className="rounded-xl bg-ink-2 py-2"><p className="text-[11px] text-muted">ระยะ</p><p className="text-sm font-semibold">{d.target_m ? `${km(d.target_m, 1)} กม.` : "–"}</p></div>
                    <div className="rounded-xl bg-ink-2 py-2"><p className="text-[11px] text-muted">เพซ</p><p className="text-sm font-semibold">{d.target_pace ? pace(d.target_pace) : "–"}</p></div>
                  </div>
                  {d.location && <p className="flex items-center gap-1.5 text-xs text-soft"><PinIcon size={14} />{d.location}</p>}
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      <span className="flex -space-x-2">{going.slice(0, 5).map((u) => <Avatar key={u} url={people.get(u)?.avatar_url ?? null} name={people.get(u)?.display_name ?? "?"} size={26} />)}</span>
                      <span className="text-xs text-muted">จอย {going.length} คน</span>
                    </span>
                    {active && (started ? (
                      mine && <Link href={`/app/run?day=${d.id}`} className="min-h-10 rounded-full bg-lime px-4 py-2 text-sm font-semibold text-ink">▶ เริ่มวิ่ง</Link>
                    ) : (
                      <form action={toggleDayAction}>
                        <input type="hidden" name="appt" value={d.id} /><input type="hidden" name="crew" value={id} /><input type="hidden" name="going" value={mine ? "0" : "1"} />
                        <button className={`min-h-10 rounded-full px-4 text-sm font-semibold ${mine ? "border border-lime text-lime" : "bg-lime text-ink"}`}>{mine ? "✓ จอยแล้ว" : "จอยวันนี้"}</button>
                      </form>
                    ))}
                  </div>
                </article>
              );
            })}
          </section>
          {past.length > 0 && (
            <section aria-labelledby="past-h" className="flex flex-col gap-2">
              <h2 id="past-h" className="text-[15px] font-semibold">ผลวิ่งที่ผ่านมา</h2>
              {past.slice().reverse().map((d) => (
                <Link key={d.id} href={`/app/crews/${id}/day/${d.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3">
                  <span className="min-w-0"><span className="block text-xs text-muted">{dayTxt(d.start_at)}</span><span className="block truncate font-semibold">{d.title}</span></span>
                  <span className="shrink-0 text-sm font-semibold text-lime">ดูผลวิ่ง ›</span>
                </Link>
              ))}
            </section>
          )}
          <section aria-labelledby="share-h" className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
            <h2 id="share-h" className="font-semibold">ชวนเพื่อนเข้าแก๊ง</h2>
            <ShareQr url={shareUrl} title={crew.name} text={`มาวิ่งด้วยกันกับแก๊ง "${crew.name}" กดเข้าแก๊งที่ Wing`} svg={svg} fileName={`crew-${crew.code}`} />
            <p className="text-xs text-muted">คนที่ยังไม่มีบัญชีจะสมัครสมาชิกก่อน แล้วกลับมาที่แก๊งนี้ให้เอง</p>
          </section>
        </div>
      )}

      {tab === "members" && (
        <section className="flex flex-col gap-2 px-5">
          {sp.error && <Alert tone="bad">{sp.error}</Alert>}
          {members.filter((m) => m.status === "active" || manager).map((m) => (
            <div key={m.user_id} className={`flex items-center gap-3 rounded-2xl border bg-card px-3.5 py-2.5 ${m.status === "pending" ? "border-[#ffb020]/60" : "border-line"}`}>
              <Avatar url={m.profile?.avatar_url ?? null} name={m.profile?.display_name ?? "?"} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{m.profile?.display_name ?? "นักวิ่ง"}{m.user_id === user.id ? " (คุณ)" : ""}</span>
                <span className="text-xs text-muted">{m.status === "pending" ? "ขอเข้าแก๊ง" : m.role === "owner" ? "หัวแก๊ง" : m.role === "admin" ? "แอดมินแก๊ง" : "สมาชิก"}</span>
              </span>
              {manager && m.status === "pending" && (
                <span className="flex gap-2">
                  {(["approve", "reject"] as const).map((op) => (
                    <form key={op} action={memberAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="user" value={m.user_id} /><input type="hidden" name="op" value={op} />
                      <button className={`min-h-9 rounded-full px-3 text-xs font-semibold ${op === "approve" ? "bg-lime text-ink" : "border border-line-2 text-muted"}`}>{op === "approve" ? "รับ" : "ปฏิเสธ"}</button>
                    </form>
                  ))}
                </span>
              )}
              {m.status === "active" && m.role !== "owner" && m.user_id !== user.id && manager && (
                <span className="flex gap-3 text-xs">
                  {me?.role === "owner" && (
                    <form action={memberAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="user" value={m.user_id} /><input type="hidden" name="op" value={m.role === "admin" ? "member" : "admin"} />
                      <button className="text-lime">{m.role === "admin" ? "ถอดแอดมิน" : "ตั้งเป็นแอดมิน"}</button>
                    </form>
                  )}
                  <form action={memberAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="user" value={m.user_id} /><input type="hidden" name="op" value="remove" />
                    <ConfirmButton message="เอาคนนี้ออกจากแก๊ง?" className="text-[#ff8a8a]">เอาออก</ConfirmButton>
                  </form>
                </span>
              )}
            </div>
          ))}
          {me && me.role !== "owner" && (
            <form action={leaveCrewAction} className="mt-2">
              <input type="hidden" name="id" value={id} />
              <ConfirmButton message="ออกจากแก๊งนี้? วันวิ่งที่จอยไว้จะถูกยกเลิก" className="text-sm text-[#ff8a8a]">{me.status === "pending" ? "ยกเลิกคำขอ" : "ออกจากแก๊ง"}</ConfirmButton>
            </form>
          )}
        </section>
      )}

      {tab === "settings" && manager && (
        <div className="flex flex-col gap-6 px-5">
          <CrewForm action={updateCrewAction} submitLabel="บันทึกการตั้งค่า" init={{ id, name: crew.name, description: crew.description, join_mode: crew.join_mode, visibility: crew.visibility ?? "public", photo_url: crew.photo_url }} />
          {me?.role === "owner" && (
            <form action={deleteCrewAction}>
              <input type="hidden" name="id" value={id} />
              <ConfirmButton message="ลบแก๊งนี้? สมาชิกและวันวิ่งที่ยังไม่ถึงจะถูกลบทั้งหมด" className="min-h-11 w-full rounded-full border border-[#ff8a8a]/50 text-sm text-[#ff8a8a]">ลบแก๊ง</ConfirmButton>
            </form>
          )}
        </div>
      )}
    </main>
  );
}
