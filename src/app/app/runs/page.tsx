import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHead } from "@/components/page-head";
import { Empty, Stat } from "@/components/ui";
import { duration, km, pace, thDate } from "@/lib/format";

export const metadata = { title: "ประวัติการวิ่ง" };

export default async function RunsPage() {
  const user = await requireUser("/app/runs");
  const supabase = await createClient();
  const [{ data: stats }, { data: runs }] = await Promise.all([
    supabase.rpc("runner_stats"),
    supabase.from("running_sessions").select("id,started_at,distance_m,moving_seconds,flags,registrations(events(name)),group_runs(name)")
      .eq("user_id", user.id).eq("status", "finished").order("started_at", { ascending: false }).limit(100),
  ]);
  const s = (stats ?? { distance_m: 0, moving_seconds: 0, sessions: 0 }) as { distance_m: number; moving_seconds: number; sessions: number };
  type Row = { id: string; started_at: string; distance_m: number; moving_seconds: number; flags: string[]; registrations: { events: { name: string } | null } | null; group_runs: { name: string } | null };
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-6">
      <PageHead title="ประวัติการวิ่ง" />
      <div className="grid grid-cols-3 gap-2.5 px-5">
        <Stat label="ครั้ง" value={s.sessions} />
        <Stat label="ระยะรวม" value={km(s.distance_m, 1)} unit="กม." />
        <Stat label="เพซเฉลี่ย" value={pace(s.distance_m ? s.moving_seconds / (s.distance_m / 1000) : null)} />
      </div>
      <div className="flex flex-col gap-2 px-5">
        {(runs ?? []).length === 0 ? <Empty title="ยังไม่มีประวัติการวิ่ง"><Link href="/app/run" className="text-lime">เริ่มวิ่งครั้งแรก</Link></Empty> :
          ((runs ?? []) as unknown as Row[]).map((r) => (
            <Link key={r.id} href={`/app/runs/${r.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{r.registrations?.events?.name ?? r.group_runs?.name ?? "วิ่งส่วนตัว"}</p>
                <p className="text-xs text-muted">{thDate(r.started_at, true)} · {duration(r.moving_seconds)} · {pace(r.moving_seconds / (Number(r.distance_m) / 1000))} /กม.</p>
              </div>
              <p className="shrink-0 font-display text-xl font-semibold">{km(r.distance_m)}<span className="ml-1 text-xs font-normal text-muted">กม.</span></p>
            </Link>
          ))}
      </div>
    </main>
  );
}
