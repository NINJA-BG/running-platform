import { requireOrgMember } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getEvent, getRoute } from "@/lib/db";
import { StaffHead } from "@/components/staff-shell";
import { RouteEditor } from "./route-editor";

export default async function RoutePage({ params }: { params: Promise<{ orgId: string; id: string; distanceId: string }> }) {
  const { orgId, id, distanceId } = await params;
  await requireOrgMember(orgId);
  const e = await getEvent(id);
  const d = e && e.organizer_id === orgId ? e.distances.find((x) => x.id === distanceId) : null;
  if (!e || !d) notFound();
  const r = await getRoute(distanceId);
  return (
    <>
      <StaffHead title={`เส้นทาง ${d.label}`} sub={e.name} actions={<Link href={`/org/${orgId}/events/${id}?tab=distances`} className="text-sm text-royal">← กลับ</Link>} />
      <RouteEditor eventId={id} distanceId={distanceId} targetM={d.distance_m} initialCoords={(r?.path ?? []).map((p) => [p.lng, p.lat] as [number, number])} initialCheckpoints={(r?.checkpoints ?? []).map(({ name, lat, lng, radius_m }) => ({ name, lat, lng, radius_m }))} center={e.location} back={`/org/${orgId}/events/${id}?tab=distances`} />
    </>
  );
}
