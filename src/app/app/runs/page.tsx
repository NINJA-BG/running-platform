import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getEvent, getGroup, mySessions, runnerStats } from "@/lib/db";
import { sportLabel, workoutLabel } from "@/lib/sports";
import { PageHead } from "@/components/page-head";
import { Empty, Stat } from "@/components/ui";
import { SportBadge } from "@/components/sport-icon";
import { WatchIcon } from "@/components/icons";
import { duration, km, pace, thDate } from "@/lib/format";

export const metadata = { title: "ประวัติการวิ่ง" };

export default async function RunsPage() {
  const user = await requireUser("/app/runs");
  const [s, runs] = await Promise.all([runnerStats(user.id), mySessions(user.id, 100)]);
  const [events, groups] = await Promise.all([
    Promise.all([...new Set(runs.map((r) => r.event_id).filter(Boolean) as string[])].map(getEvent)),
    Promise.all([...new Set(runs.map((r) => r.group_id).filter(Boolean) as string[])].map(getGroup)),
  ]);
  const name = (r: (typeof runs)[number]) => events.find((e) => e?.id === r.event_id)?.name ?? groups.find((g) => g?.id === r.group_id)?.name ?? `${sportLabel(r.sport)}ส่วนตัว`;
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-6">
      <PageHead title="ประวัติการวิ่ง" right={<Link href="/app/runs/import" className="flex min-h-10 items-center gap-1.5 rounded-full border border-line-2 px-3.5 text-sm"><WatchIcon size={17} />นำเข้าจากนาฬิกา</Link>} />
      <div className="grid grid-cols-3 gap-2.5 px-5">
        <Stat label="ครั้ง" value={s.sessions} />
        <Stat label="ระยะรวม" value={km(s.distance_m, 1)} unit="กม." />
        <Stat label="เพซเฉลี่ย" value={pace(s.distance_m ? s.moving_seconds / (s.distance_m / 1000) : null)} />
      </div>
      <div className="flex flex-col gap-2 px-5">
        {runs.length === 0 ? <Empty title="ยังไม่มีประวัติการวิ่ง"><Link href="/app/run" className="text-lime">เริ่มวิ่งครั้งแรก</Link></Empty> :
          runs.map((r) => (
            <Link key={r.id} href={`/app/runs/${r.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-card px-3.5 py-3 transition-colors active:bg-ink-2">
              <SportBadge sport={r.sport ?? "run"} ring={r.event_id ? "event" : r.group_id ? "group" : null} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate font-semibold">
                  <span className="truncate">{name(r)}</span>
                  {r.client_info?.startsWith("import:strava") && <span className="shrink-0 rounded-full bg-[#fc5200]/15 px-1.5 py-px text-[10px] font-semibold text-[#ff8a4c]">Strava</span>}
                  {r.client_info?.startsWith("import:") && !r.client_info.startsWith("import:strava") && <span className="shrink-0 rounded-full bg-line px-1.5 py-px text-[10px] text-soft"><WatchIcon size={11} className="-mt-px mr-0.5 inline" />นาฬิกา</span>}
                </p>
                <p className="text-xs text-muted">{sportLabel(r.sport)}{workoutLabel(r.sport, r.run_type) ? ` · ${workoutLabel(r.sport, r.run_type)}` : ""} · {thDate(r.started_at, true)} · {duration(r.moving_seconds)} · {pace(r.moving_seconds / (Number(r.distance_m) / 1000))} /กม.</p>
              </div>
              <p className="shrink-0 font-display text-xl font-semibold">{km(r.distance_m)}<span className="ml-1 text-xs font-normal text-muted">กม.</span></p>
            </Link>
          ))}
      </div>
    </main>
  );
}
