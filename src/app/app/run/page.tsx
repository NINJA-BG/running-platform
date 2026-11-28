import { nowMs } from "@/lib/time";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHead } from "@/components/page-head";
import { RunTracker, type RunContext } from "./run-tracker";

export const metadata = { title: "วิ่ง" };

export default async function RunPage({ searchParams }: { searchParams: Promise<{ registration?: string; group?: string; free?: string }> }) {
  const user = await requireUser("/app/run");
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: prefs } = await supabase.from("notification_prefs").select("km_split,vibrate,goal").eq("user_id", user.id).maybeSingle();
  const alerts = { km: prefs?.km_split ?? true, vibrate: prefs?.vibrate ?? true, goal: prefs?.goal ?? true };

  let ctx: RunContext | null = null;
  if (sp.registration) {
    const { data: r } = await supabase
      .from("registrations")
      .select("id,events(name,competition_type,start_at,end_at,event_type),event_distances(label,distance_m),race_results(distance_m)")
      .eq("id", sp.registration).eq("user_id", user.id).eq("status", "registered").maybeSingle();
    if (r) {
      const ev = r.events as unknown as { name: string; competition_type: string; event_type: string };
      const d = r.event_distances as unknown as { label: string; distance_m: number };
      const res = (Array.isArray(r.race_results) ? r.race_results[0] : r.race_results) as { distance_m: number } | null;
      ctx = {
        kind: "registration", id: r.id, title: ev.name, subtitle: `${d.label} · ${ev.competition_type === "distance" ? "สะสมระยะ" : "Race"}`,
        targetM: d.distance_m, accumulate: ev.competition_type === "distance", priorM: ev.competition_type === "distance" ? Number(res?.distance_m ?? 0) : 0,
      };
    }
  } else if (sp.group) {
    const { data: g } = await supabase.from("group_runs").select("id,name,target_m").eq("id", sp.group).maybeSingle();
    if (g) ctx = { kind: "group", id: g.id, title: g.name, subtitle: "วิ่งกลุ่ม", targetM: g.target_m, accumulate: false, priorM: 0 };
  } else if (sp.free) {
    ctx = { kind: "free", id: null, title: "วิ่งส่วนตัว", subtitle: "ไม่นับเข้างานใด", targetM: null, accumulate: false, priorM: 0 };
  }

  if (!ctx) {
    const now = new Date().toISOString();
    const [{ data: regs }, { data: groups }] = await Promise.all([
      supabase.from("registrations").select("id,events!inner(name,status,start_at,end_at),event_distances(label)")
        .eq("user_id", user.id).eq("status", "registered").in("events.status", ["published", "registration_closed", "ongoing"]).lte("events.start_at", now).gte("events.end_at", now),
      supabase.from("group_run_members").select("group_runs!inner(id,name,start_at)").eq("user_id", user.id)
        .gte("group_runs.start_at", new Date(nowMs() - 12 * 3600e3).toISOString()).lte("group_runs.start_at", new Date(nowMs() + 12 * 3600e3).toISOString()),
    ]);
    type R = { id: string; events: { name: string }; event_distances: { label: string } };
    type G = { group_runs: { id: string; name: string } };
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-3 pb-8">
        <PageHead title="วิ่งให้อะไร?" back="/app" />
        <div className="flex flex-col gap-3 px-5">
          {((regs ?? []) as unknown as R[]).map((r) => (
            <Link key={r.id} href={`/app/run?registration=${r.id}`} className="rounded-2xl border border-lime bg-lime-soft p-4">
              <p className="font-semibold">{r.events.name}</p><p className="text-sm text-soft">{r.event_distances.label} · ผลนับเข้างานนี้</p>
            </Link>
          ))}
          {((groups ?? []) as unknown as G[]).map((g) => (
            <Link key={g.group_runs.id} href={`/app/run?group=${g.group_runs.id}`} className="rounded-2xl border border-line bg-card p-4">
              <p className="font-semibold">{g.group_runs.name}</p><p className="text-sm text-muted">วิ่งกลุ่ม · ผลขึ้นในสรุปกลุ่ม</p>
            </Link>
          ))}
          <Link href="/app/run?free=1" className="rounded-2xl border border-line bg-card p-4">
            <p className="font-semibold">วิ่งส่วนตัว</p><p className="text-sm text-muted">บันทึกเป็นประวัติ ไม่นับเข้างานใด</p>
          </Link>
          <p className="text-xs text-muted">งานที่ยังไม่ถึงวันวิ่ง จะเลือกได้เมื่อถึงช่วงเวลาของงาน</p>
        </div>
      </main>
    );
  }

  return <RunTracker ctx={ctx} alerts={alerts} />;
}
