"use client";
import { WatchIcon } from "@/components/icons";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { parseActivityFile, summarize, thinPoints, type FilePoint } from "@/lib/activity-file";
import { SPORTS, isSport, type SportId } from "@/lib/sports";
import { duration, km, pace, thDate } from "@/lib/format";
import { friendlyError } from "@/lib/errors";
import { Alert } from "@/components/ui";

type Reg = { id: string; title: string; from: number; to: number };

export function ImportForm({ regs }: { regs: Reg[] }) {
  const router = useRouter();
  const [file, setFile] = useState<{ name: string; points: FilePoint[] } | null>(null);
  const [sport, setSport] = useState<SportId>("run");
  const [reg, setReg] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(f?: File) {
    if (!f) return;
    setError(null);
    setFile(null);
    setBusy(true);
    try {
      const a = await parseActivityFile(f);
      if (a.points.length < 2) throw new Error("BAD_FILE");
      setFile({ name: f.name, points: a.points });
      if (isSport(a.sport)) setSport(a.sport);
      const start = a.points[0].t;
      setReg(regs.find((r) => start >= r.from && start <= r.to)?.id ?? "");
    } catch {
      setError(friendlyError("BAD_FILE"));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const pts = thinPoints(file.points, 8000);
      const res = await fetch("/api/runs/import", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ points: pts, sport, registration: reg || null, source: file.name.split(".").pop() }),
      });
      const j = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !j.id) throw new Error(j.error ?? "SERVER_ERROR");
      router.replace(`/app/runs/${j.id}?new=1`);
    } catch (e) {
      setError(friendlyError((e as Error).message));
      setBusy(false);
    }
  }

  const sum = file ? summarize(file.points) : null;
  const fits = sum ? regs.filter((r) => sum.start >= r.from && sum.start <= r.to) : [];

  return (
    <div className="flex flex-col gap-4 px-5">
      <label className="relative flex min-h-36 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line-2 bg-ink-2 px-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-lime-soft text-lime"><WatchIcon size={28} /></span>
        <span className="font-semibold">{busy && !file ? "กำลังอ่านไฟล์…" : file ? file.name : "เลือกไฟล์จากนาฬิกา"}</span>
        <span className="text-xs text-muted">.fit · .gpx · .tcx</span>
        <input type="file" accept=".fit,.gpx,.tcx,application/gpx+xml,application/vnd.garmin.tcx+xml,application/octet-stream" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 opacity-0" />
      </label>

      {sum && (
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
          <p className="text-xs text-muted">{thDate(new Date(sum.start).toISOString(), true)}</p>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div><p className="font-display text-2xl font-semibold">{km(sum.distanceM)}</p><p className="text-[11px] text-muted">กม. (ประมาณ)</p></div>
            <div><p className="font-display text-2xl font-semibold">{duration(sum.seconds)}</p><p className="text-[11px] text-muted">เวลารวม</p></div>
            <div><p className="font-display text-2xl font-semibold">{pace(sum.distanceM > 0 ? sum.seconds / (sum.distanceM / 1000) : null)}</p><p className="text-[11px] text-muted">/กม.</p></div>
          </div>
          <p className="text-xs text-muted">{sum.hasHr ? "มีข้อมูลหัวใจ" : "ไม่มีข้อมูลหัวใจ"} · {sum.hasAlt ? "มีความสูง" : "ไม่มีความสูง"} · ระบบคิดระยะและเวลาวิ่งจริงอีกครั้งหลังนำเข้า</p>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">กีฬา</legend>
            <div className="flex flex-wrap gap-2">
              {SPORTS.map((s) => <button key={s.id} type="button" aria-pressed={sport === s.id} onClick={() => setSport(s.id)} className={`min-h-10 rounded-full border-[1.5px] px-3.5 text-sm ${sport === s.id ? "border-lime bg-lime-soft text-lime" : "border-line-2"}`}>{s.label}</button>)}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">บันทึกให้</legend>
            <div className="flex flex-col gap-2">
              <button type="button" aria-pressed={!reg} onClick={() => setReg("")} className={`rounded-xl border-[1.5px] px-3.5 py-2.5 text-left text-sm ${!reg ? "border-lime bg-lime-soft" : "border-line-2"}`}>บันทึกส่วนตัว</button>
              {fits.map((r) => <button key={r.id} type="button" aria-pressed={reg === r.id} onClick={() => setReg(r.id)} className={`rounded-xl border-[1.5px] px-3.5 py-2.5 text-left text-sm ${reg === r.id ? "border-lime bg-lime-soft" : "border-line-2"}`}>{r.title}</button>)}
            </div>
            {reg && <p className="mt-2 text-xs text-muted">ผลที่นำเข้าจะรอผู้จัดตรวจก่อนขึ้น Leaderboard</p>}
            {!fits.length && regs.length > 0 && <p className="mt-2 text-xs text-muted">เวลาที่วิ่งในไฟล์ไม่ตรงกับช่วงของงานที่สมัครไว้</p>}
          </fieldset>
        </section>
      )}

      {error && <Alert tone="bad">{error}</Alert>}
      {file && <button type="button" onClick={save} disabled={busy} className="min-h-14 rounded-full bg-lime font-display text-lg font-semibold text-ink disabled:opacity-60">{busy ? "กำลังนำเข้า…" : "นำเข้าการวิ่งนี้"}</button>}

      <details className="rounded-2xl border border-line bg-card p-4 text-sm leading-relaxed">
        <summary className="cursor-pointer font-semibold">เอาไฟล์จากนาฬิกายังไง</summary>
        <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-soft">
          <li><b>Garmin:</b> เปิดกิจกรรมในเว็บ Garmin Connect › ปุ่มตั้งค่า (ฟันเฟือง) › Export Original (.fit) หรือ Export to GPX</li>
          <li><b>Strava:</b> เปิดกิจกรรมในเว็บ strava.com › เมนู … › Export GPX</li>
          <li><b>Apple Watch:</b> Apple ไม่มีปุ่มส่งออก ใช้แอปเสริมที่ส่งออก .fit/.gpx จาก Apple Health เช่น HealthFit หรือ RunGap</li>
          <li><b>Coros / Polar / Suunto / Huawei / Amazfit:</b> ใช้เมนูส่งออก (Export) .fit หรือ .gpx ในแอปของนาฬิกา หรือเชื่อมแอปนั้นกับ Strava แล้วส่งออกจาก Strava</li>
        </ul>
        <p className="mt-3 text-muted">ดูชีพจรสดระหว่างวิ่ง: นาฬิกาหลายรุ่น (เช่น Garmin, Polar, Coros) เปิดโหมด &quot;ส่งสัญญาณหัวใจ / Broadcast Heart Rate&quot; ได้ แล้วกด &quot;เชื่อมสายคาดอก&quot; ในหน้าวิ่ง (Chrome บน Android)</p>
      </details>
    </div>
  );
}
