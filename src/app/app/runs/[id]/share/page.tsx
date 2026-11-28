import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHead } from "@/components/page-head";
import { ShareMaker } from "./share-maker";
import type { LngLat } from "@/components/route-map";

export const metadata = { title: "แชร์และบันทึกภาพ" };

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/app/runs/${id}/share`);
  const supabase = await createClient();
  const { data: s } = await supabase.from("running_sessions").select("id,user_id,started_at,distance_m,moving_seconds,group_id,registrations(events(name)),group_runs(name)").eq("id", id).maybeSingle();
  if (!s || s.user_id !== user.id) notFound();
  const { data: route } = await supabase.rpc("get_session_route", { p_session: id });
  let group: { name: string; members: { name: string; distance_m: number; seconds: number }[] } | null = null;
  if (s.group_id) {
    const { data: gs } = await supabase.rpc("group_summary", { p_group: s.group_id });
    const rows = ((gs ?? []) as { display_name: string; distance_m: number; moving_seconds: number; finished: boolean }[]).filter((r) => r.finished);
    group = { name: (s.group_runs as unknown as { name: string }).name, members: rows.map((r) => ({ name: r.display_name, distance_m: Number(r.distance_m), seconds: r.moving_seconds })) };
  }
  const title = (s.registrations as unknown as { events: { name: string } } | null)?.events.name ?? (s.group_runs as unknown as { name: string } | null)?.name ?? "วิ่งส่วนตัว";
  return (
    <main className="mx-auto flex max-w-xl flex-col pb-8">
      <PageHead title="แชร์และบันทึกภาพ" back={`/app/runs/${id}`} />
      <ShareMaker
        run={{ title, startedAt: s.started_at, distanceM: Number(s.distance_m), seconds: s.moving_seconds, route: (route as { coordinates: LngLat[] } | null)?.coordinates ?? [] }}
        group={group}
        profileUrl={user.profile.username ? `/u/${user.profile.username}` : null}
      />
    </main>
  );
}
