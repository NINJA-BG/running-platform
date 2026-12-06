import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { C, getDoc, getEvent, getGroup, getSession, groupSummary, sessionRouteFor, type Appointment } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { ShareMaker } from "./share-maker";

export const metadata = { title: "แชร์และบันทึกภาพ" };

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/app/runs/${id}/share`);
  const s = await getSession(id);
  if (!s || s.user_id !== user.id) notFound();
  const [route, ev, g, appt] = await Promise.all([
    sessionRouteFor({ id: user.id, role: user.role }, s),
    getEvent(s.event_id),
    s.group_id ? getGroup(s.group_id) : null,
    s.appointment_id ? getDoc<Appointment>(C.appointments, s.appointment_id) : null,
  ]);
  // Per-km splits: detailed rows when the run has them, else the plain per-km seconds.
  const splits = s.split_rows?.length
    ? s.split_rows.map((r) => ({ km: r.km, pace: r.pace }))
    : (s.splits ?? []).filter((x) => x > 0).map((x) => ({ km: 1, pace: x }));
  let group: { name: string; members: { name: string; distance_m: number; seconds: number }[] } | null = null;
  if (g) {
    const rows = (await groupSummary(g.id)).filter((r) => r.finished);
    group = { name: g.name, members: rows.map((r) => ({ name: r.display_name, distance_m: r.distance_m, seconds: r.moving_seconds })) };
  }
  const title = ev?.name ?? appt?.title ?? g?.name ?? "วิ่งส่วนตัว";
  const place = ev?.location_name ?? appt?.location ?? null;
  return (
    <main className="mx-auto flex max-w-xl flex-col pb-8">
      <PageHead title="แชร์และบันทึกภาพ" back={`/app/runs/${id}`} />
      <ShareMaker
        run={{ title, startedAt: s.started_at, distanceM: Number(s.distance_m), seconds: s.moving_seconds, route: (route ?? []).map((p) => [p.lng, p.lat] as [number, number]), splits, elevGain: s.elev_gain ?? null, elevMax: null, place }}
        group={group}
        profileUrl={user.profile.username ? `/u/${user.profile.username}` : null}
      />
    </main>
  );
}
