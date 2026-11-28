import { nowMs } from "@/lib/time";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getEvent, getGroup, getPrefs, getRegistration, isGroupMember, myGroups, myRegistrations } from "@/lib/db";
import { getDoc, C, type RaceResult } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { RunTracker, type RunContext } from "./run-tracker";

export const metadata = { title: "วิ่ง" };

export default async function RunPage({ searchParams }: { searchParams: Promise<{ registration?: string; group?: string; free?: string }> }) {
  const user = await requireUser("/app/run");
  const sp = await searchParams;
  const prefs = await getPrefs(user.id);
  const alerts = { km: prefs.km_split, vibrate: prefs.vibrate, goal: prefs.goal };

  let ctx: RunContext | null = null;
  if (sp.registration) {
    const r = await getRegistration(sp.registration);
    const ev = r && r.user_id === user.id && r.status === "registered" ? await getEvent(r.event_id) : null;
    const d = ev?.distances.find((x) => x.id === r!.distance_id);
    if (r && ev && d) {
      const res = await getDoc<RaceResult>(C.results, r.id);
      ctx = {
        kind: "registration", id: r.id, title: ev.name, subtitle: `${d.label} · ${ev.competition_type === "distance" ? "สะสมระยะ" : "Race"}`,
        targetM: d.distance_m, accumulate: ev.competition_type === "distance", priorM: ev.competition_type === "distance" ? Number(res?.distance_m ?? 0) : 0,
      };
    }
  } else if (sp.group) {
    const g = (await isGroupMember(user.id, sp.group)) ? await getGroup(sp.group) : null;
    if (g) ctx = { kind: "group", id: g.id, title: g.name, subtitle: "วิ่งกลุ่ม", targetM: g.target_m, accumulate: false, priorM: 0 };
  } else if (sp.free) {
    ctx = { kind: "free", id: null, title: "วิ่งส่วนตัว", subtitle: "ไม่นับเข้างานใด", targetM: null, accumulate: false, priorM: 0 };
  }

  if (!ctx) {
    const now = nowMs();
    const [allRegs, allGroups] = await Promise.all([myRegistrations(user.id), myGroups(user.id)]);
    const regs = allRegs
      .filter((r) => r.status === "registered" && ["published", "registration_closed", "ongoing"].includes(r.event.status) && Date.parse(r.event.start_at) <= now && Date.parse(r.event.end_at) >= now)
      .map((r) => ({ id: r.id, events: { name: r.event.name }, event_distances: { label: r.distance?.label ?? "" } }));
    const groups = allGroups
      .filter((g) => Math.abs(Date.parse(g.start_at) - now) <= 12 * 3600e3)
      .map((g) => ({ group_runs: { id: g.id, name: g.name } }));
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-3 pb-8">
        <PageHead title="วิ่งให้อะไร?" back="/app" />
        <div className="flex flex-col gap-3 px-5">
          {regs.map((r) => (
            <Link key={r.id} href={`/app/run?registration=${r.id}`} className="rounded-2xl border border-lime bg-lime-soft p-4">
              <p className="font-semibold">{r.events.name}</p><p className="text-sm text-soft">{r.event_distances.label} · ผลนับเข้างานนี้</p>
            </Link>
          ))}
          {groups.map((g) => (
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
