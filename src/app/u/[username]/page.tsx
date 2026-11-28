import { requireConfigured } from "@/lib/config-guard";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { Avatar, Button, Empty } from "@/components/ui";
import { RouteSvg } from "@/components/route-map";
import { getActor } from "@/lib/auth";
import { col, list, C, getEvent, mySessions, publicProfile, sessionPhotos, sessionRouteFor, type Appointment } from "@/lib/db";
import { duration, km, pace, thDate } from "@/lib/format";
import { toggleFollow } from "@/app/actions/social";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  return { title: `@${username}` };
}

export default async function PublicProfile({ params }: { params: Promise<{ username: string }> }) {
  requireConfigured();
  const { username } = await params;
  const me = await getActor();
  const view = await publicProfile(me, username);
  if (!view) notFound();
  const p = { ...view.profile, user_id: view.profile.id };
  if (view.hidden) {
    return (
      <div className="theme-runner min-h-app">
        <PublicHeader />
        <main className="mx-auto flex max-w-xl flex-col items-center gap-3 px-5 py-12 text-center">
          <Avatar url={p.avatar_url} name={p.display_name} size={96} />
          <h1 className="font-display text-2xl font-semibold">{p.display_name}</h1>
          <p className="text-sm text-muted">โปรไฟล์นี้เปิดให้เฉพาะเพื่อนดู</p>
          {me ? (
            p.allow_follow ? (
              <form action={toggleFollow} className="w-full">
                <input type="hidden" name="user_id" value={p.user_id} /><input type="hidden" name="follow" value="1" /><input type="hidden" name="back" value={`/u/${p.username}`} />
                <Button tone="lime" className="w-full">ติดตาม</Button>
              </form>
            ) : null
          ) : <Link href={`/login?next=/u/${p.username}`} className="w-full rounded-full bg-lime px-5 py-3 font-semibold text-ink">เข้าสู่ระบบ</Link>}
        </main>
      </div>
    );
  }
  const s = view.stats;
  const nowIso = new Date().toISOString();
  const [apptsAll, sessionsRaw] = await Promise.all([
    list<Appointment>(col(C.appointments).where("owner_id", "==", p.user_id)),
    mySessions(p.user_id, 6),
  ]);
  const appts = apptsAll.filter((a) => a.visibility === "public" && a.start_at >= nowIso).sort((a, b) => a.start_at.localeCompare(b.start_at)).slice(0, 5);
  const sessions = await Promise.all(sessionsRaw.map(async (x) => ({
    ...x,
    event: x.event_id ? await getEvent(x.event_id) : null,
    photos: await sessionPhotos(x.id),
    route: await sessionRouteFor(me, x, view.profile),
  })));
  const isMe = me?.id === p.user_id;
  return (
    <div className="theme-runner min-h-app">
      <PublicHeader />
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 py-8">
        <section className="flex flex-col items-center gap-2 text-center">
          <Avatar url={p.avatar_url} name={p.display_name} size={96} />
          <h1 className="font-display text-2xl font-semibold">{p.display_name}</h1>
          <p className="text-sm text-muted">@{p.username}{p.city ? ` · ${p.city}` : ""}</p>
          {p.bio && <p className="max-w-sm text-sm leading-relaxed text-soft">{p.bio}</p>}
          <div className="mt-1 flex gap-8">
            <div><p className="font-display text-xl font-semibold">{s.followers}</p><p className="text-xs text-muted">ผู้ติดตาม</p></div>
            <div><p className="font-display text-xl font-semibold">{s.following}</p><p className="text-xs text-muted">กำลังติดตาม</p></div>
            <div><p className="font-display text-xl font-semibold">{km(s.month_distance_m, 1)}</p><p className="text-xs text-muted">กม. เดือนนี้</p></div>
          </div>
          {isMe ? (
            <Link href="/app/me" className="mt-2 text-sm text-lime">แก้ไขโปรไฟล์</Link>
          ) : me ? (
            p.allow_follow || s.i_follow ? (
              <form action={toggleFollow} className="mt-2 w-full">
                <input type="hidden" name="user_id" value={p.user_id} />
                <input type="hidden" name="follow" value={s.i_follow ? "0" : "1"} />
                <input type="hidden" name="back" value={`/u/${p.username}`} />
                <Button tone={s.i_follow ? "outline-dark" : "lime"} className="w-full">{s.i_follow ? (s.follows_me ? "เพื่อนกัน · เลิกติดตาม" : "ติดตามอยู่ · เลิกติดตาม") : s.follows_me ? "ติดตามกลับ" : "ติดตาม"}</Button>
              </form>
            ) : (
              <p className="mt-2 text-sm text-muted">ผู้ใช้นี้ปิดการติดตาม</p>
            )
          ) : (
            <Link href={`/login?next=/u/${p.username}`} className="mt-2 w-full rounded-full bg-lime px-5 py-3 font-semibold text-ink">เข้าสู่ระบบเพื่อติดตาม</Link>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">นัดวิ่งที่เปิดให้เข้าร่วม</h2>
          {appts.length === 0 ? <p className="text-sm text-muted">ยังไม่มีนัดสาธารณะ</p> : appts.map((a) => (
            <div key={a.id} className="rounded-xl border border-l-4 border-line border-l-lime bg-card p-3.5">
              <div className="flex justify-between gap-2"><span className="font-semibold">{a.title}</span><span className="font-display text-lime">{thDate(a.start_at, true)}</span></div>
              <p className="text-[13px] text-muted">{a.target_m ? `${km(a.target_m, 1)} กม. · ` : ""}{a.location ?? ""}</p>
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">วิ่งล่าสุด</h2>
          {sessions.length === 0 ? <Empty title="ยังไม่มีการวิ่งที่แสดงได้" /> : sessions.map((x) => (
            <article key={x.id} className="overflow-hidden rounded-2xl border border-line bg-card">
              {x.photos.length > 0 ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={x.photos[0].url} alt="รูปจากการวิ่ง" className="h-48 w-full object-cover" />
              ) : x.route ? <RouteSvg lines={[{ coords: x.route.map((q) => [q.lng, q.lat] as [number, number]) }]} height={150} /> : null}
              <div className="p-3.5">
                <p className="font-semibold">{x.event?.name ?? (x.group_id ? "วิ่งกลุ่ม" : "วิ่งส่วนตัว")}</p>
                <p className="text-[13px] text-muted">{thDate(x.started_at)} · {km(x.distance_m)} กม. · {duration(x.moving_seconds)} · {pace(x.moving_seconds / (Number(x.distance_m) / 1000))} /กม.</p>
              </div>
            </article>
          ))}
          <p className="text-xs text-[#7a827e]">เส้นทางในหน้านี้ซ่อนช่วงต้นและท้ายไว้ตามการตั้งค่าของเจ้าของ</p>
        </section>
      </main>
    </div>
  );
}
