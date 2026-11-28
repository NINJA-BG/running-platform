import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { StaffHead } from "@/components/staff-shell";
import { RouteEditor } from "./route-editor";

export default async function RoutePage({ params }: { params: Promise<{ orgId: string; id: string; distanceId: string }> }) {
  const { orgId, id, distanceId } = await params;
  const supabase = await createClient();
  const { data: d } = await supabase.from("event_distances").select("id,label,distance_m,events(name,location)").eq("id", distanceId).eq("event_id", id).maybeSingle();
  if (!d) notFound();
  const { data: routes } = await supabase.rpc("get_event_routes", { p_event: id });
  const r = ((routes ?? []) as { distance_id: string; path: { coordinates: [number, number][] }; checkpoints: { name: string; lat: number; lng: number; radius_m: number }[] }[]).find((x) => x.distance_id === distanceId);
  return (
    <>
      <StaffHead title={`เส้นทาง ${d.label}`} sub={(d.events as unknown as { name: string }).name} actions={<Link href={`/org/${orgId}/events/${id}?tab=distances`} className="text-sm text-royal">← กลับ</Link>} />
      <RouteEditor distanceId={distanceId} targetM={d.distance_m} initialCoords={r?.path.coordinates ?? []} initialCheckpoints={r?.checkpoints ?? []} back={`/org/${orgId}/events/${id}?tab=distances`} />
    </>
  );
}
