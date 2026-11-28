"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { get, set, del } from "idb-keyval";
import { judgePoint, liveStats, recentPace, signalLevel, MIN_INTERVAL_MS, type GpsPoint, type SignalLevel } from "@/lib/gps";
import { duration, pace } from "@/lib/format";
import { friendlyError } from "@/lib/errors";

export type RunContext = { kind: "registration" | "group" | "free"; id: string | null; title: string; subtitle: string; targetM: number | null; accumulate: boolean; priorM: number };
type Phase = "idle" | "starting" | "running" | "paused" | "finishing" | "done";

const qKey = (s: string) => `gps-q:${s}`;
const metaKey = (s: string) => `gps-meta:${s}`;

// Calls the run API. Returns { data } or { error: CODE } (network errors included).
async function api<T>(path: string, body: unknown): Promise<{ data?: T; error?: string }> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok || json.error) return { error: json.error ?? `HTTP_${res.status}` };
    return { data: json };
  } catch {
    return { error: "Failed to fetch" };
  }
}

export function RunTracker({ ctx, alerts }: { ctx: RunContext; alerts: { km: boolean; vibrate: boolean; goal: boolean } }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [points, setPoints] = useState<GpsPoint[]>([]);
  const [baseM, setBaseM] = useState(0);
  const [activeMs, setActiveMs] = useState(0);
  const [queued, setQueued] = useState(0);
  const [online, setOnline] = useState(true);
  const [lastFix, setLastFix] = useState<{ at: number; acc: number } | null>(null);
  const [now, setNow] = useState(0);
  const [flash, setFlash] = useState<{ title: string; body: string } | null>(null);
  const canVibrate = typeof navigator !== "undefined" && "vibrate" in navigator;

  const watchId = useRef<number | null>(null);
  const seq = useRef(0);
  const seg = useRef(1);
  const lastRecorded = useRef(0);
  const runningSince = useRef<number | null>(null);
  const accumulatedMs = useRef(0);
  const flushing = useRef(false);
  const kmSeen = useRef(0);
  const goalSeen = useRef(false);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const phaseRef = useRef<Phase>("idle");
  const sessionIdRef = useRef<string | null>(null);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const stats = liveStats(points);
  const distanceM = baseM + stats.distanceM;
  const elapsedS = Math.floor(activeMs / 1000);
  const currentPace = recentPace(points);
  const avgPace = distanceM > 30 ? elapsedS / (distanceM / 1000) : null;
  const signal: SignalLevel = signalLevel(lastFix?.at ?? null, lastFix?.acc ?? null, now);
  const eventTotal = ctx.accumulate ? ctx.priorM + distanceM : distanceM;

  const notify = useCallback((title: string, body: string, pattern: number[]) => {
    if (alerts.vibrate && canVibrate) {
      try { navigator.vibrate(pattern); } catch {}
    }
    setFlash({ title, body });
    window.setTimeout(() => setFlash(null), 3500);
  }, [alerts.vibrate, canVibrate]);

  // tick clock
  useEffect(() => {
    const t = window.setInterval(() => {
      setNow(Date.now());
      if (runningSince.current) setActiveMs(accumulatedMs.current + (Date.now() - runningSince.current));
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  // online/offline
  useEffect(() => {
    const up = () => setOnline(navigator.onLine);
    up();
    window.addEventListener("online", up);
    window.addEventListener("offline", up);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", up); };
  }, []);

  // km + goal alerts
  useEffect(() => {
    if (phase !== "running") return;
    const kmNow = Math.floor(distanceM / 1000);
    if (alerts.km && kmNow > kmSeen.current && kmNow >= 1) {
      kmSeen.current = kmNow;
      notify(`กม. ที่ ${kmNow} · ${pace(stats.lastKmSplitSeconds)} /กม.`, `เวลารวม ${duration(elapsedS)}`, [120]);
    } else if (kmNow > kmSeen.current) kmSeen.current = kmNow;
    if (alerts.goal && ctx.targetM && !goalSeen.current && eventTotal >= ctx.targetM) {
      goalSeen.current = true;
      notify(`ครบเป้าหมาย ${(ctx.targetM / 1000).toFixed(ctx.targetM % 1000 ? 1 : 0)} กม. แล้ว!`, "วิ่งต่อได้ หรือกดหยุดพักเพื่อจบ", [200, 100, 200, 100, 400]);
    }
  }, [distanceM, eventTotal, phase, alerts, ctx.targetM, notify, stats.lastKmSplitSeconds, elapsedS]);

  const persistMeta = useCallback(async (sid: string) => {
    await set(metaKey(sid), { seq: seq.current, seg: seg.current, accumulatedMs: accumulatedMs.current + (runningSince.current ? Date.now() - runningSince.current : 0) });
  }, []);

  const flush = useCallback(async (sid: string, all = false): Promise<boolean> => {
    if (flushing.current) return false;
    flushing.current = true;
    try {
      let queue: GpsPoint[] = (await get(qKey(sid))) ?? [];
      setQueued(queue.length);
      while (queue.length > 0) {
        if (!navigator.onLine) return false;
        const batch = queue.slice(0, 200);
        const { error: err } = await api(`/api/runs/${sid}/points`, { points: batch });
        if (err) {
          if (/SESSION_CLOSED|SESSION_NOT_FOUND/.test(err)) { await del(qKey(sid)); setQueued(0); return true; }
          return false;
        }
        const sent = new Set(batch.map((p) => p.seq));
        const latest: GpsPoint[] = (await get(qKey(sid))) ?? [];
        queue = latest.filter((p) => !sent.has(p.seq));
        await set(qKey(sid), queue);
        setQueued(queue.length);
        if (!all) break;
      }
      return queue.length === 0;
    } finally {
      flushing.current = false;
    }
  }, []);

  // periodic upload
  useEffect(() => {
    if (!sessionId || (phase !== "running" && phase !== "paused")) return;
    const t = window.setInterval(() => { flush(sessionId); persistMeta(sessionId); }, 20000);
    const onOnline = () => flush(sessionId, true);
    window.addEventListener("online", onOnline);
    return () => { window.clearInterval(t); window.removeEventListener("online", onOnline); };
  }, [sessionId, phase, flush, persistMeta]);

  const acquireWakeLock = useCallback(async () => {
    try {
      if ("wakeLock" in navigator && document.visibilityState === "visible") wakeLock.current = await navigator.wakeLock.request("screen");
    } catch {}
  }, []);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible" && phaseRef.current === "running") acquireWakeLock(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [acquireWakeLock]);

  const onPosition = useCallback(async (pos: GeolocationPosition) => {
    setLastFix({ at: Date.now(), acc: pos.coords.accuracy });
    if (phaseRef.current !== "running" || !sessionIdRef.current) return;
    const t = pos.timestamp || Date.now();
    if (t - lastRecorded.current < MIN_INTERVAL_MS - 250) return;
    lastRecorded.current = t;
    seq.current += 1;
    const p: GpsPoint = { seq: seq.current, t, lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy * 10) / 10, seg: seg.current };
    const sid = sessionIdRef.current;
    const q: GpsPoint[] = (await get(qKey(sid))) ?? [];
    q.push(p);
    await set(qKey(sid), q);
    setQueued(q.length);
    setPoints((prev) => {
      const last = prev.length ? prev[prev.length - 1] : null;
      return judgePoint(last && last.seg === p.seg ? last : null, p).ok ? [...prev, p] : prev;
    });
  }, []);
  const onGeoError = useCallback((e: GeolocationPositionError) => {
    if (e.code === e.PERMISSION_DENIED) setError("ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง เปิดสิทธิ์ตำแหน่งให้เว็บนี้ในการตั้งค่าเบราว์เซอร์ แล้วลองใหม่");
  }, []);

  const startWatch = useCallback(() => {
    if (watchId.current !== null) return;
    watchId.current = navigator.geolocation.watchPosition(onPosition, onGeoError, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }, [onPosition, onGeoError]);

  useEffect(() => () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    wakeLock.current?.release().catch(() => {});
  }, []);

  async function start() {
    setError(null);
    if (!("geolocation" in navigator)) { setError("อุปกรณ์นี้ไม่รองรับ GPS ผ่านเว็บ"); return; }
    setPhase("starting");
    try {
      await new Promise<GeolocationPosition>((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 20000 }));
    } catch (e) {
      const ge = e as GeolocationPositionError;
      setError(ge.code === 1 ? "ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง เปิดสิทธิ์ตำแหน่งให้เว็บนี้ในการตั้งค่าเบราว์เซอร์ แล้วลองใหม่" : "ยังหาสัญญาณ GPS ไม่เจอ ลองออกไปที่โล่งแล้วกดเริ่มอีกครั้ง");
      setPhase("idle");
      return;
    }
    const { data: row, error: err } = await api<{ id: string; distance_m: number; last_seq: number; status: string }>("/api/runs", {
      registration: ctx.kind === "registration" ? ctx.id : null,
      group: ctx.kind === "group" ? ctx.id : null,
      client: navigator.userAgent.slice(0, 200),
    });
    if (err || !row) { setError(friendlyError(err)); setPhase("idle"); return; }
    const sid = row.id;
    const meta = (await get(metaKey(sid))) as { seq: number; seg: number; accumulatedMs: number } | undefined;
    seq.current = Math.max(meta?.seq ?? 0, row?.last_seq ?? 0);
    seg.current = (meta?.seg ?? 0) + (meta ? 1 : 0) || 1;
    accumulatedMs.current = meta?.accumulatedMs ?? 0;
    setBaseM(Number(row?.distance_m ?? 0));
    kmSeen.current = Math.floor(Number(row?.distance_m ?? 0) / 1000);
    goalSeen.current = Boolean(ctx.targetM && (ctx.accumulate ? ctx.priorM : 0) + Number(row?.distance_m ?? 0) >= ctx.targetM);
    setSessionId(sid);
    sessionIdRef.current = sid;
    runningSince.current = Date.now();
    setActiveMs(accumulatedMs.current);
    phaseRef.current = "running";
    setPhase("running");
    if (row.status === "paused") await api(`/api/runs/${sid}/pause`, { paused: false });
    startWatch();
    acquireWakeLock();
    persistMeta(sid);
  }

  async function pause() {
    if (!sessionId) return;
    if (runningSince.current) accumulatedMs.current += Date.now() - runningSince.current;
    runningSince.current = null;
    setActiveMs(accumulatedMs.current);
    phaseRef.current = "paused";
    setPhase("paused");
    wakeLock.current?.release().catch(() => {});
    await persistMeta(sessionId);
    api(`/api/runs/${sessionId}/pause`, { paused: true });
    flush(sessionId, true);
  }

  async function resume() {
    if (!sessionId) return;
    seg.current += 1;
    lastRecorded.current = 0;
    runningSince.current = Date.now();
    phaseRef.current = "running";
    setPhase("running");
    acquireWakeLock();
    await persistMeta(sessionId);
    api(`/api/runs/${sessionId}/pause`, { paused: false });
  }

  async function finish() {
    if (!sessionId) return;
    setPhase("finishing");
    setError(null);
    let ok = false;
    for (let i = 0; i < 3 && !ok; i++) {
      ok = await flush(sessionId, true);
      if (!ok) await new Promise((r) => setTimeout(r, 1500));
    }
    if (!ok) {
      setError("ยังส่งข้อมูล GPS ไม่ครบ รอให้มีสัญญาณอินเทอร์เน็ตแล้วกดจบอีกครั้ง ข้อมูลยังเก็บอยู่ในเครื่อง");
      setPhase("paused");
      return;
    }
    const { error: err } = await api(`/api/runs/${sessionId}/finish`, {});
    if (err) { setError(friendlyError(err)); setPhase("paused"); return; }
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    await del(qKey(sessionId));
    await del(metaKey(sessionId));
    setPhase("done");
    router.replace(`/app/runs/${sessionId}?new=1`);
  }

  const signalStyle = {
    good: { label: `GPS ดี ±${Math.round(lastFix?.acc ?? 0)} ม.`, cls: "border-lime bg-lime-soft text-lime" },
    weak: { label: `GPS อ่อน ±${Math.round(lastFix?.acc ?? 0)} ม.`, cls: "border-warn-dark bg-[#2a1e0b] text-warn-dark" },
    lost: { label: phase === "idle" ? "ยังไม่เริ่มจับสัญญาณ" : "GPS ขาดหาย", cls: "border-bad-dark bg-[#2a1212] text-bad-dark" },
  }[signal];

  return (
    <main className="relative mx-auto flex min-h-dvh max-w-xl flex-col gap-3 overflow-hidden px-5 pb-8 pt-6">
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-muted">{phase === "idle" ? "พร้อมบันทึกให้" : "กำลังบันทึกให้"}</p>
          <p className="truncate text-[15px] font-semibold">{ctx.title}</p>
        </div>
        <span role="status" className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold ${signalStyle.cls}`}>
          <span aria-hidden="true" className="size-2 rounded-full bg-current" />{signalStyle.label}
        </span>
      </header>

      {!online && (
        <div role="status" className="rounded-xl border border-warn-dark bg-[#2a1e0b] px-3 py-2.5 text-[13px] leading-relaxed text-[#ffd3a3]">
          ออฟไลน์อยู่ บันทึกเก็บไว้ในเครื่องแล้ว {queued} จุด จะส่งเองเมื่อกลับมาออนไลน์
        </div>
      )}
      {error && <div role="alert" className="rounded-xl border border-bad-dark bg-[#2a1212] px-3 py-2.5 text-[13px] text-[#ffc2c2]">{error}</div>}

      <section className="flex flex-1 flex-col items-center justify-center gap-7 text-center">
        <div>
          <p className="text-sm font-medium text-muted">เวลา</p>
          <p className={`font-display text-6xl font-semibold leading-none tabular ${phase === "paused" ? "text-muted" : ""}`}>{duration(elapsedS)}</p>
        </div>
        <div>
          <p className="text-sm font-medium text-muted">ระยะทาง</p>
          <p className={`font-display text-8xl font-bold leading-[0.95] tabular ${phase === "paused" ? "text-muted" : "text-lime"}`}>
            {(distanceM / 1000).toFixed(2)}<span className="ml-1.5 text-2xl font-medium text-muted">กม.</span>
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-3">
          <div className="rounded-2xl border border-line bg-card p-3"><p className="text-[13px] text-muted">เพซตอนนี้</p><p className="font-display text-3xl font-semibold">{pace(currentPace)} <span className="text-sm font-normal text-muted">/กม.</span></p></div>
          <div className="rounded-2xl border border-line bg-card p-3"><p className="text-[13px] text-muted">เพซเฉลี่ย</p><p className="font-display text-3xl font-semibold">{pace(avgPace)} <span className="text-sm font-normal text-muted">/กม.</span></p></div>
        </div>
        {ctx.targetM ? (
          <div className="flex w-full flex-col gap-1.5">
            <div className="flex justify-between text-[13px] text-muted">
              <span>{ctx.accumulate ? "สะสมในงาน" : "เป้าหมาย"}</span>
              <span>{(eventTotal / 1000).toFixed(2)} / {(ctx.targetM / 1000).toFixed(1)} กม.{eventTotal >= ctx.targetM ? " · ครบแล้ว" : ""}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded bg-line"><div className="h-full bg-lime" style={{ width: `${Math.min(100, (eventTotal / ctx.targetM) * 100)}%` }} /></div>
          </div>
        ) : <p className="text-[13px] text-muted">{ctx.subtitle}</p>}
      </section>

      {phase === "idle" || phase === "starting" ? (
        <div className="flex flex-col gap-2.5">
          <p className="text-center text-xs leading-relaxed text-muted">
            เปิดหน้าจอค้างไว้ระหว่างวิ่ง เพื่อให้ GPS บันทึกต่อเนื่อง (iPhone หยุดส่งตำแหน่งเมื่อปิดจอหรือสลับแอป)
            {!canVibrate && " · เครื่องนี้สั่นจากเว็บไม่ได้ แจ้งทุก 1 กม. จะขึ้นบนจออย่างเดียว"}
          </p>
          <button type="button" onClick={start} disabled={phase === "starting"} className="min-h-16 rounded-full bg-lime font-display text-xl font-semibold text-ink disabled:opacity-60">
            {phase === "starting" ? "กำลังหาสัญญาณ GPS…" : "เริ่มวิ่ง"}
          </button>
        </div>
      ) : phase === "running" ? (
        <button type="button" onClick={pause} className="min-h-16 rounded-full bg-lime font-display text-xl font-semibold text-ink">หยุดพัก</button>
      ) : (
        <div className="flex flex-col gap-2.5">
          <p role="status" className="text-center text-[13px] text-[#ffd3a3]">{phase === "finishing" ? `กำลังส่งข้อมูลและคำนวณผล… (${queued} จุดค้างส่ง)` : "หยุดพักอยู่ เวลาและระยะทางหยุดนับ"}</p>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={resume} disabled={phase === "finishing"} className="min-h-16 rounded-full bg-lime font-display text-lg font-semibold text-ink disabled:opacity-50">วิ่งต่อ</button>
            <button type="button" onClick={finish} disabled={phase === "finishing"} className="min-h-16 rounded-full border-[1.5px] border-bad-dark font-display text-lg font-semibold text-[#ff8a8a] disabled:opacity-50">จบการวิ่ง</button>
          </div>
        </div>
      )}

      {flash && (
        <div role="alert" className="absolute inset-x-3 top-3 flex items-center gap-3 rounded-[20px] bg-lime px-4 py-3.5 text-ink shadow-2xl">
          <div><p className="font-display text-lg font-bold">{flash.title}</p><p className="text-[13px] font-medium">{flash.body}</p></div>
        </div>
      )}
    </main>
  );
}
