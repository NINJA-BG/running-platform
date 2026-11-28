import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHead } from "@/components/page-head";
import { Alert, Card } from "@/components/ui";
import { RouteMap, type LngLat } from "@/components/route-map";
import { duration, km, pace, thDate } from "@/lib/format";
import { analyzeRun } from "@/lib/health";
import { FLAG_TH } from "@/components/status";
import { Photos } from "./photos";
import { FeelCheck } from "./feel";

export const metadata = { title: "สรุปการวิ่ง" };

export default async function RunSummary({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { id } = await params;
  const { new: isNew } = await searchParams;
  const user = await requireUser(`/app/runs/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: s } = await supabase.from("running_sessions")
    .select("*, registrations(id,event_id,events(id,name,competition_type),event_distances(distance_m,label),race_results(id,status,completed,reject_reason,distance_m)), group_runs(id,name)")
    .eq("id", id).maybeSingle();
  if (!s || s.user_id !== user.id) notFound();
  const [{ data: route }, { data: splitsRaw }, { data: stats }, { data: photos }, { data: hist }] = await Promise.all([
    supabase.rpc("get_session_route", { p_session: id }),
    supabase.rpc("get_session_splits", { p_session: id }),
    supabase.rpc("runner_stats"),
    supabase.from("run_photos").select("id,path").eq("session_id", id).order("created_at"),
    supabase.from("running_sessions").select("distance_m,moving_seconds").eq("user_id", user.id).eq("status", "finished").neq("id", id).order("started_at", { ascending: false }).limit(20),
  ]);
  const splits = ((splitsRaw ?? []) as number[]).filter((x) => x > 0);
  const st = (stats ?? { week_distance_m: 0, prev4_week_avg_m: 0 }) as { week_distance_m: number; prev4_week_avg_m: number };
  const histD = (hist ?? []).reduce((a, h) => a + Number(h.distance_m), 0);
  const histT = (hist ?? []).reduce((a, h) => a + h.moving_seconds, 0);
  const health = analyzeRun({
    distanceM: Number(s.distance_m), movingSeconds: s.moving_seconds, splits,
    weightKg: user.profile.weight_kg ? Number(user.profile.weight_kg) : null,
    typicalPaceS: histD > 3000 ? histT / (histD / 1000) : null,
    weekDistanceM: Number(st.week_distance_m), prev4WeekAvgM: Number(st.prev4_week_avg_m),
  });
  const reg = s.registrations as unknown as { id: string; events: { id: string; name: string; competition_type: string }; event_distances: { distance_m: number; label: string }; race_results: { id: string; status: string; completed: boolean; reject_reason: string | null } | { id: string; status: string; completed: boolean; reject_reason: string | null }[] | null } | null;
  const result = reg ? (Array.isArray(reg.race_results) ? reg.race_results[0] : reg.race_results) : null;
  const title = reg?.events.name ?? (s.group_runs as { name: string } | null)?.name ?? "วิ่งส่วนตัว";
  const maxSplit = Math.max(...splits, 1), minSplit = Math.min(...splits, maxSplit);
  const fastest = Math.min(...splits);
  const photoList = (photos ?? []).map((p) => ({ id: p.id, path: p.path, url: supabase.storage.from("run-photos").getPublicUrl(p.path).data.publicUrl }));
  const effortTh = { easy: "เบา", moderate: "ปานกลาง", hard: "ค่อนข้างหนัก" } as const;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 pb-8">
      <PageHead title="สรุปการวิ่ง" back="/app/runs" right={
        <Link href={`/app/runs/${id}/share`} aria-label="แชร์และบันทึกภาพ" className="flex size-11 items-center justify-center rounded-full bg-card">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>
        </Link>} />
      <div className="flex flex-col gap-3 px-5">
        {result && (
          result.status === "pending" ? <Alert tone="warn"><b>รอผู้จัดตรวจสอบผล</b> · ผลจะขึ้น Leaderboard เมื่อผ่านการตรวจ</Alert>
          : result.status === "rejected" ? <Alert tone="bad"><b>ผลไม่ผ่านการตรวจ</b>{result.reject_reason ? ` · ${result.reject_reason}` : ""}</Alert>
          : <Alert tone="ok"><b>ผลผ่านการตรวจแล้ว</b>{result.completed ? " · ครบระยะ" : " · ยังไม่ครบระยะ"} <Link href={`/events/${reg!.events.id}/leaderboard`} className="ml-1 text-lime underline">ดูอันดับ</Link></Alert>
        )}
        {isNew && !result && <Alert tone="ok">บันทึกการวิ่งแล้ว</Alert>}
        {s.flags?.length > 0 && <Alert tone="warn">สิ่งที่ระบบพบ: {s.flags.map((f: string) => FLAG_TH[f] ?? f).join(" · ")}</Alert>}

        <Card className="flex flex-col gap-2 bg-ink-2">
          {route ? <RouteMap lines={[{ coords: (route as { coordinates: LngLat[] }).coordinates }]} height={200} /> : <p className="py-6 text-center text-sm text-muted">ไม่มีเส้นทางให้แสดง</p>}
          <p className="font-display text-[22px] font-extrabold italic leading-tight">{title}</p>
          <p className="text-xs text-muted">{thDate(s.started_at, true)}{reg ? ` · ${reg.event_distances.label}` : ""}</p>
        </Card>

        <div className="grid grid-cols-2 gap-2.5">
          <Card><p className="text-xs text-muted">ระยะทาง</p><p className="font-display text-3xl font-semibold">{km(s.distance_m)} <span className="text-sm font-normal text-muted">กม.</span></p></Card>
          <Card><p className="text-xs text-muted">เวลาที่วิ่ง</p><p className="font-display text-3xl font-semibold">{duration(s.moving_seconds)}</p></Card>
          <Card><p className="text-xs text-muted">เพซเฉลี่ย</p><p className="font-display text-3xl font-semibold">{pace(health.paceS)} <span className="text-sm font-normal text-muted">/กม.</span></p></Card>
          <Card><p className="text-xs text-muted">จุด GPS ที่ใช้ได้</p><p className="font-display text-3xl font-semibold">{s.total_points ? Math.round((s.valid_points / s.total_points) * 100) : 0}<span className="text-sm font-normal text-muted">%</span></p></Card>
        </div>

        {splits.length > 0 && (
          <Card className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between"><h2 className="text-sm font-semibold">เพซรายกิโลเมตร</h2><span className="text-[11px] text-muted">แท่งสูง = เร็วกว่า</span></div>
            <div className="grid h-20 items-end gap-1" style={{ gridTemplateColumns: `repeat(${splits.length}, minmax(0,1fr))` }}>
              {splits.map((x, i) => <div key={i} title={`กม. ${i + 1} · ${pace(x)} /กม.`} className="rounded-t" style={{ height: 20 + Math.round(((maxSplit - x) / Math.max(maxSplit - minSplit, 1)) * 56), background: x === fastest ? "#c6f432" : "#4a5350" }} />)}
            </div>
            <div className="grid gap-1 text-center text-[11px] text-muted" style={{ gridTemplateColumns: `repeat(${splits.length}, minmax(0,1fr))` }}>{splits.map((_, i) => <span key={i}>{i + 1}</span>)}</div>
          </Card>
        )}

        <Photos sessionId={id} userId={user.id} initial={photoList} />

        <section aria-labelledby="health-h" className="flex flex-col gap-3 rounded-[18px] border border-line bg-ink-2 p-4">
          <div>
            <h2 id="health-h" className="text-base font-semibold">วิเคราะห์สุขภาพเบื้องต้น</h2>
            <p className="text-xs text-muted">จาก GPS ครั้งนี้ ประวัติของคุณ{user.profile.weight_kg ? ` และน้ำหนัก ${user.profile.weight_kg} กก.` : ""}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-card p-3"><p className="text-[11px] text-muted">พลังงานที่ใช้ (ประมาณ)</p><p className="font-display text-2xl font-semibold">{health.caloriesKcal ? `~${health.caloriesKcal}` : "-"} <span className="text-xs font-normal text-muted">kcal</span></p>{!health.caloriesKcal && <Link href="/app/me" className="text-[11px] text-lime">ใส่น้ำหนักในโปรไฟล์</Link>}</div>
            <div className="rounded-xl bg-card p-3"><p className="text-[11px] text-muted">ความหนัก</p><p className={`font-display text-2xl font-semibold ${health.effort === "hard" ? "text-warn-dark" : ""}`}>{health.effort ? effortTh[health.effort] : "-"}</p>{!health.effort && <p className="text-[11px] text-muted">ต้องมีประวัติอย่างน้อย 3 กม.</p>}</div>
          </div>
          <ul className="flex flex-col gap-2.5 text-[13px] leading-relaxed">
            {health.negativeSplit !== null && (
              <li className="flex gap-2.5"><span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${health.negativeSplit || (health.splitSpreadS ?? 99) <= 30 ? "bg-lime" : "bg-warn-dark"}`} />
                <span>{health.negativeSplit ? <><b>คุมเพซได้ดี</b> ครึ่งหลังเร็วกว่าครึ่งแรก {Math.abs(health.halfDiffS!)} วิ/กม. (negative split)</> : <><b>ครึ่งหลังช้าลง</b> {health.halfDiffS} วิ/กม.</>} · แต่ละกิโลต่างกันไม่เกิน {health.splitSpreadS} วิ</span></li>
            )}
            {health.paceVsTypicalS !== null && (
              <li className="flex gap-2.5"><span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${health.paceVsTypicalS < -10 ? "bg-warn-dark" : "bg-lime"}`} />
                <span>{health.paceVsTypicalS < 0 ? <><b>เร็วกว่าปกติ</b> {Math.abs(health.paceVsTypicalS)} วิ/กม. เทียบกับเพซเฉลี่ยของคุณ</> : <><b>{health.paceVsTypicalS === 0 ? "เท่ากับเพซปกติ" : `ช้ากว่าปกติ ${health.paceVsTypicalS} วิ/กม.`}</b> เหมาะกับการวิ่งฟื้นฟู</>}</span></li>
            )}
            {health.loadIncreasePct !== null && (
              <li className="flex gap-2.5"><span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${health.loadWarning ? "bg-warn-dark" : "bg-lime"}`} />
                <span><b>{health.loadWarning ? "ระยะสัปดาห์นี้เพิ่มเร็ว" : "ระยะสัปดาห์นี้อยู่ในเกณฑ์"}</b> {km(st.week_distance_m, 1)} กม. เทียบค่าเฉลี่ย 4 สัปดาห์ {km(st.prev4_week_avg_m, 1)} กม. ({health.loadIncreasePct > 0 ? "+" : ""}{health.loadIncreasePct}%){health.loadWarning ? " เสี่ยงบาดเจ็บถ้าเพิ่มต่อเนื่อง" : ""}</span></li>
            )}
          </ul>
          <div className="rounded-xl bg-lime-soft p-3 text-[13px] leading-relaxed">
            <p className="font-semibold text-lime">แนะนำถัดไป</p>
            <p>{health.effort === "hard" || health.loadWarning ? "พักหรือวิ่งเบา ๆ 1–2 วัน" : "วิ่งต่อได้ตามแผน มีวันพักอย่างน้อย 1 วันต่อสัปดาห์"} ดื่มน้ำ และกินอาหารที่มีคาร์บกับโปรตีนภายใน 1 ชม. หลังวิ่ง</p>
          </div>
          <FeelCheck />
          <p className="text-xs leading-relaxed text-muted">ยังไม่มีข้อมูลหัวใจ เพราะ GPS วัดไม่ได้ · ข้อมูลนี้เป็นการประมาณ ไม่ใช่คำวินิจฉัยทางการแพทย์</p>
        </section>

        <div className="grid grid-cols-2 gap-2.5">
          <Link href={`/app/runs/${id}/share`} className="flex min-h-13 items-center justify-center rounded-full border border-lime font-semibold text-lime">แชร์ / บันทึกภาพ</Link>
          {result?.status === "verified" && result.completed ? (
            <Link href={`/app/certificate/${result.id}`} className="flex min-h-13 items-center justify-center rounded-full bg-lime font-semibold text-ink">ใบประกาศ</Link>
          ) : (
            <Link href="/app" className="flex min-h-13 items-center justify-center rounded-full bg-lime font-display text-lg font-semibold text-ink">เสร็จสิ้น</Link>
          )}
        </div>
      </div>
    </main>
  );
}
