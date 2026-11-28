import { requireConfigured } from "@/lib/config-guard";
import { nowMs } from "@/lib/time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicHeader } from "@/components/public-header";
import { Alert, Badge, LinkButton } from "@/components/ui";
import { RouteMap } from "@/components/route-map";
import { getActor } from "@/lib/auth";
import { C, getDoc, getEventForViewer, getEventRoutes, getOrganizer, pairId, type Category, type Registration } from "@/lib/db";
import { thDate } from "@/lib/format";
import { COMP_TYPE_TH, EVENT_STATUS_TH, EVENT_STATUS_TONE, EVENT_TYPE_TH } from "@/components/status";
import { RegisterForm } from "./register-form";
import { ShareQr } from "@/components/share-qr";
import { absoluteUrl, qrSvg } from "@/lib/qr";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  requireConfigured();
  const { id } = await params;
  const user = await getActor();
  const ev = await getEventForViewer(user, id);
  if (!ev) notFound();
  const [org, cat, routeRows, myReg] = await Promise.all([
    getOrganizer(ev.organizer_id),
    ev.category_id ? getDoc<Category>(C.categories, ev.category_id) : null,
    getEventRoutes(ev),
    user ? getDoc<Registration>(C.registrations, pairId(id, user.id)) : null,
  ]);
  const e = { ...ev, organizers: { name: org?.name ?? "" }, event_categories: cat ? { name: cat.name } : null };
  const count = ev.reg_count;
  const distances = [...ev.distances].sort((x, y) => x.sort - y.sort || x.distance_m - y.distance_m)
    .map((d) => ({ distance_id: d.id, label: d.label, distance_m: d.distance_m, max_participants: d.max_participants, registered: ev.dist_counts[d.id] ?? 0 }));
  const now = nowMs();
  const regOpen = ["published", "ongoing"].includes(e.status) && now >= Date.parse(e.reg_start_at) && now <= Date.parse(e.reg_end_at);
  const full = e.max_participants !== null && Number(count ?? 0) >= e.max_participants;
  const reg = myReg && myReg.status === "registered" ? { id: myReg.id, reg_no: myReg.reg_no, event_distances: { label: distances.find((d) => d.distance_id === myReg.distance_id)?.label ?? "" } } : null;
  const shareUrl = await absoluteUrl(`/events/${id}`);
  const shareSvg = await qrSvg(shareUrl);
  const canRun = reg && ["published", "registration_closed", "ongoing"].includes(e.status) && now <= Date.parse(e.end_at);

  return (
    <div className="theme-runner min-h-app">
      <PublicHeader />
      <main className="mx-auto grid max-w-5xl gap-6 px-5 py-8 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-5">
          <div className={`flex min-h-36 flex-col justify-end rounded-2xl bg-cover bg-center p-5 ${e.event_type === "virtual" ? "bg-lime text-ink" : "bg-[#1e2a10] text-lime"}`}
            style={e.banner_url ? { backgroundImage: `linear-gradient(to top, rgba(11,13,12,.9), rgba(11,13,12,.2)), url(${e.banner_url})`, color: "#f4f6f2" } : undefined}>
            <span className="text-sm font-semibold">{EVENT_TYPE_TH[e.event_type]} · {COMP_TYPE_TH[e.competition_type]}{e.event_categories?.name ? ` · ${e.event_categories.name}` : ""}</span>
            <h1 className="font-display text-3xl font-extrabold italic leading-tight">{e.name}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={EVENT_STATUS_TONE[e.status]}>{EVENT_STATUS_TH[e.status]}</Badge>
            <span className="text-sm text-muted">จัดโดย {e.organizers?.name}</span>
          </div>
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-[15px]">
            <dt className="text-muted">วันจัดงาน</dt><dd>{thDate(e.start_at, true)} – {thDate(e.end_at, true)}</dd>
            <dt className="text-muted">สถานที่</dt><dd>{e.event_type === "virtual" ? "วิ่งที่ไหนก็ได้ บันทึกผ่าน GPS" : e.location_name ?? "-"}</dd>
            <dt className="text-muted">รับสมัคร</dt><dd>{thDate(e.reg_start_at)} – {thDate(e.reg_end_at)} · สมัครแล้ว {Number(count ?? 0)}{e.max_participants ? ` / ${e.max_participants}` : ""} คน</dd>
            <dt className="text-muted">ระยะ</dt><dd>{distances.map((d) => d.label).join(" / ") || "-"}</dd>
          </dl>
          {e.description && <p className="whitespace-pre-line leading-relaxed text-soft">{e.description}</p>}
          {e.rules && (
            <section>
              <h2 className="mb-1 font-semibold">กติกา</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-soft">{e.rules}</p>
            </section>
          )}
          {routeRows.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="font-semibold">เส้นทาง</h2>
              {routeRows.map((r) => (
                <div key={r.distance_id} className="flex flex-col gap-1">
                  <span className="text-sm text-muted">{distances.find((d) => d.distance_id === r.distance_id)?.label} · Checkpoint {r.checkpoints.length} จุด</span>
                  <RouteMap lines={[{ coords: r.path.map((p) => [p.lng, p.lat] as [number, number]) }]} points={r.checkpoints.map((c) => ({ lng: c.lng, lat: c.lat, label: c.name }))} />
                </div>
              ))}
            </section>
          )}
          <Link href={`/events/${id}/leaderboard`} className="text-lime">ดู Leaderboard →</Link>
        </div>

        <aside className="flex h-fit flex-col gap-4 rounded-2xl border border-line bg-card p-5 lg:sticky lg:top-6">
          {reg ? (
            <>
              <div className="rounded-xl border-[1.5px] border-lime bg-lime-soft p-4">
                <p className="text-sm text-soft">สมัครแล้ว · {reg.event_distances?.label}</p>
                <p className="font-display text-3xl font-semibold text-lime">{reg.reg_no}</p>
              </div>
              {canRun ? (
                now >= Date.parse(e.start_at) - (e.event_type === "onsite" ? 2 * 3600e3 : 0) ? (
                  <LinkButton href={`/app/run?registration=${reg.id}`} className="min-h-14 font-display text-lg">เริ่มวิ่งให้งานนี้</LinkButton>
                ) : (
                  <Alert tone="info">เริ่มบันทึกการวิ่งได้ตั้งแต่ {thDate(e.start_at, true)}</Alert>
                )
              ) : null}
              <LinkButton href="/app/my-events" tone="outline-dark">ดูงานที่สมัคร</LinkButton>
            </>
          ) : !regOpen ? (
            <Alert tone="info">{now < Date.parse(e.reg_start_at) ? `เปิดรับสมัคร ${thDate(e.reg_start_at, true)}` : "ปิดรับสมัครแล้ว"}</Alert>
          ) : full ? (
            <Alert tone="warn">กิจกรรมนี้เต็มแล้ว</Alert>
          ) : !user ? (
            <>
              <p className="text-sm text-soft">เข้าสู่ระบบเพื่อสมัคร ใช้เวลาไม่ถึง 1 นาที</p>
              <LinkButton href={`/login?next=/events/${id}`}>เข้าสู่ระบบเพื่อสมัคร</LinkButton>
              <LinkButton href="/register" tone="outline-dark">สมัครสมาชิกฟรี</LinkButton>
            </>
          ) : distances.length === 0 ? (
            <Alert tone="warn">ผู้จัดยังไม่ได้กำหนดระยะ</Alert>
          ) : (
            <RegisterForm eventId={id} distances={distances.map((d) => ({ ...d, registered: Number(d.registered) }))} />
          )}
          <details className="group border-t border-line pt-4">
            <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
              แชร์กิจกรรม <span className="text-sm font-normal text-muted">QR code · ลิงก์</span>
            </summary>
            <div className="pt-4">
              <ShareQr url={shareUrl} title={e.name} text={`ชวนสมัคร "${e.name}" สมัครฟรีที่ Wing`} svg={shareSvg} fileName={`event-${e.code}`} />
            </div>
          </details>
        </aside>
      </main>
    </div>
  );
}
