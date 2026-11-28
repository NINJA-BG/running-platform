import { nowMs } from "@/lib/time";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { myRegistrations } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { Alert, Badge, Empty } from "@/components/ui";
import { km, thDate } from "@/lib/format";
import { EVENT_STATUS_TH, RESULT_STATUS_TH } from "@/components/status";
import { cancelRegistration } from "@/app/actions/registration";
import { ConfirmButton } from "@/components/confirm-button";

export const metadata = { title: "งานที่สมัคร" };

export default async function MyEvents({ searchParams }: { searchParams: Promise<{ registered?: string; cancelled?: string; error?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser("/app/my-events");
  const regs = await myRegistrations(user.id);
  const rows = regs.filter((r) => r.distance).sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => ({ id: r.id, reg_no: r.reg_no, status: r.status, events: r.event, event_distances: r.distance!, race_results: r.result }));
  const now = nowMs();
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 pb-6">
      <PageHead title="งานที่สมัคร" back="/app" />
      <div className="flex flex-col gap-3 px-5">
        {sp.registered && <Alert tone="ok">สมัครสำเร็จ · เลขที่สมัคร <b className="font-display text-lg text-lime">{sp.registered}</b></Alert>}
        {sp.cancelled && <Alert tone="info">ยกเลิกการสมัครแล้ว ที่นั่งคืนให้คนอื่นแล้ว</Alert>}
        {sp.error && <Alert tone="bad">{sp.error}</Alert>}
        {rows.length === 0 ? <Empty title="ยังไม่ได้สมัครงาน"><Link href="/events" className="text-lime">ดูกิจกรรมที่เปิดรับ</Link></Empty> : rows.map((r) => {
          const res = r.race_results;
          const cancelled = r.status === "cancelled";
          const canCancel = !cancelled && now <= Date.parse(r.events.reg_end_at) && !res;
          const canRun = !cancelled && ["published", "registration_closed", "ongoing"].includes(r.events.status) && now >= Date.parse(r.events.start_at) && now <= Date.parse(r.events.end_at);
          return (
            <article key={r.id} className={`flex flex-col gap-2 rounded-2xl border bg-card p-4 ${cancelled ? "border-line opacity-60" : "border-line"}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link href={`/events/${r.events.id}`} className="font-semibold">{r.events.name}</Link>
                  <p className="text-xs text-muted">{r.event_distances.label} · {thDate(r.events.start_at)} – {thDate(r.events.end_at)}</p>
                </div>
                <span className="font-display text-lg font-semibold text-lime">{r.reg_no}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {cancelled ? <Badge>ยกเลิกแล้ว</Badge> : <Badge tone="info">{EVENT_STATUS_TH[r.events.status]}</Badge>}
                {res && <Badge tone={res.status === "verified" ? "ok" : res.status === "rejected" ? "bad" : "warn"}>{RESULT_STATUS_TH[res.status]}{r.events.competition_type === "distance" ? ` · ${km(res.distance_m, 1)}/${km(r.event_distances.distance_m, 1)} กม.` : res.completed ? " · ครบระยะ" : ""}</Badge>}
              </div>
              <div className="flex flex-wrap gap-2">
                {canRun && <Link href={`/app/run?registration=${r.id}`} className="rounded-full bg-lime px-4 py-2 text-sm font-semibold text-ink">เริ่มวิ่งให้งานนี้</Link>}
                {res?.status === "verified" && res.completed && <Link href={`/app/certificate/${res.id}`} className="rounded-full border border-lime px-4 py-2 text-sm text-lime">ใบประกาศ</Link>}
                <Link href={`/events/${r.events.id}/leaderboard`} className="rounded-full border border-line-2 px-4 py-2 text-sm">อันดับ</Link>
                {canCancel && (
                  <form action={cancelRegistration}>
                    <input type="hidden" name="registration_id" value={r.id} />
                    <ConfirmButton message="ยกเลิกแล้วที่นั่งจะคืนให้คนอื่นทันที ยืนยันยกเลิก?" className="rounded-full px-3 py-2 text-sm text-[#ff8a8a]">ยกเลิกการสมัคร</ConfirmButton>
                  </form>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
