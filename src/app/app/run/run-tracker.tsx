"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { get, set, del } from "idb-keyval";
import { judgePoint, liveStats, recentPace, signalLevel, MIN_INTERVAL_MS, type GpsPoint, type SignalLevel } from "@/lib/gps";
import { duration, pace } from "@/lib/format";
import { friendlyError } from "@/lib/errors";
import Link from "next/link";
import dynamic from "next/dynamic";
import { SPORTS, typesFor, sportLabel, workoutLabel, isSport, type SportId } from "@/lib/sports";
import { connectHr, hrSupported } from "@/lib/heart-rate";
import { clearLiveNotification, isIos, showLiveNotification, type LiveState } from "@/lib/live-card";

const LiveMap = dynamic(() => import("@/components/live-map").then((m) => m.LiveMap), { ssr: false, loading: () => <div className="absolute inset-0 bg-ink-2" /> });

export type RunContext = { kind: "registration" | "group" | "free"; id: string | null; title: string; subtitle: string; targetM: number | null; accumulate: boolean; priorM: number; href: string };
export type RunChoice = { href: string; title: string; sub: string; kind: "free" | "registration" | "group" };
type Props = {
  ctx: RunContext;
  alerts: { km: boolean; vibrate: boolean; goal: boolean };
  choices: RunChoice[];
  planned: [number, number][];
  checkpoints: { lat: number; lng: number; name: string }[];
  notice: string | null;
  locked?: boolean; // registration outside its running window: Start stays off
};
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

export function RunTracker({ ctx, alerts, choices, planned, checkpoints, notice, locked }: Props) {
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
  // Browser-only facts live in state (set after mount) so the server HTML matches the first client render.
  const [canVibrate, setCanVibrate] = useState(true);
  const [here, setHere] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [sport, setSport] = useState<SportId>("run");
  const [runType, setRunType] = useState<string | null>(null);
  const [view, setView] = useState<"map" | "stats">("map");
  const [sheet, setSheet] = useState<null | "sport" | "type" | "target">(null);
  // Step 1: choose sport + workout type (+ what it counts for). Step 2: map and the Start button.
  const [step, setStep] = useState<"choose" | "ready">("choose");
  const [hr, setHr] = useState<number | null>(null);
  const [hrName, setHrName] = useState<string | null>(null);
  const [canHr, setCanHr] = useState(false);
  const [ios, setIos] = useState(false);
  const hrRef = useRef<number | null>(null);
  const hrConn = useRef<{ disconnect: () => void } | null>(null);

  // Remember the last sport and workout type, like Strava.
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const s = localStorage.getItem("wing-sport");
        if (isSport(s)) setSport(s);
        const t = localStorage.getItem("wing-run-type");
        if (t) setRunType(t);
        const onIos = isIos();
        setIos(onIos);
        setCanHr(hrSupported());
        setCanVibrate("vibrate" in navigator);

      } catch {}
    }, 0);
    return () => window.clearTimeout(id);
  }, []);
  const chooseSport = (s: SportId) => {
    setSport(s);
    const keep = runType && typesFor(s).some((t) => t.id === runType) ? runType : null;
    setRunType(keep);
    try { localStorage.setItem("wing-sport", s); if (!keep) localStorage.removeItem("wing-run-type"); } catch {}
  };
  async function pairHr() {
    setError(null);
    try {
      hrConn.current?.disconnect();
      const c = await connectHr((bpm) => { hrRef.current = bpm; setHr(bpm); });
      hrConn.current = c;
      setHrName(c.name);
    } catch (e) {
      const m = (e as Error)?.name;
      if (m !== "NotFoundError") setError("เชื่อมสายคาดอกไม่สำเร็จ เปิด Bluetooth และใส่สายให้แนบผิว แล้วลองใหม่");
    }
  }
  const chooseType = (t: string | null) => {
    setRunType(t);
    try { if (t) localStorage.setItem("wing-run-type", t); else localStorage.removeItem("wing-run-type"); } catch {}
  };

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
    setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy });
    if (phaseRef.current !== "running" || !sessionIdRef.current) return;
    const t = pos.timestamp || Date.now();
    if (t - lastRecorded.current < MIN_INTERVAL_MS - 250) return;
    lastRecorded.current = t;
    seq.current += 1;
    const p: GpsPoint = {
      seq: seq.current, t, lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy * 10) / 10, seg: seg.current,
      alt: pos.coords.altitude === null ? null : Math.round(pos.coords.altitude * 10) / 10,
      hr: hrRef.current,
    };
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

  useEffect(() => {
    if ("geolocation" in navigator) startWatch();
  }, [startWatch]);

  useEffect(() => () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    wakeLock.current?.release().catch(() => {});
    hrConn.current?.disconnect();
    clearLiveNotification();
  }, []);

  async function start() {
    setError(null);
    // Pick the workout type first (like Strava), then press Start.
    if (!runType && typesFor(sport).length) { setStep("choose"); return; }
    if (!("geolocation" in navigator)) { setError("อุปกรณ์นี้ไม่รองรับ GPS ผ่านเว็บ"); return; }
    setPhase("starting");
    // Live card on the lock screen (Android): ask once, from this tap. Never touches audio.
    if (!ios && typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => {});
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
      sport,
      run_type: runType,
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
    clearLiveNotification();
    setPhase("done");
    router.replace(`/app/runs/${sessionId}?new=1`);
  }

  // Lock-screen buttons call the latest pause/resume.
  const pauseRef = useRef<() => void>(() => {});
  const resumeRef = useRef<() => void>(() => {});
  useEffect(() => {
    pauseRef.current = () => { if (phaseRef.current === "running") pause(); };
    resumeRef.current = () => { if (phaseRef.current === "paused") resume(); };
  });
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== "wing-live") return;
      if (e.data.action === "live-pause") pauseRef.current();
      if (e.data.action === "live-resume") resumeRef.current();
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, []);

  // Keep the lock-screen card up to date (Android every 10 s, iPhone every 5 s, and on pause/resume).
  const liveSent = useRef<{ at: number; phase: string }>({ at: 0, phase: "" });
  useEffect(() => {
    if (ios || (phase !== "running" && phase !== "paused")) return;
    const st: LiveState = { phase, distanceM, seconds: elapsedS, pace: currentPace ?? avgPace, hr, title: ctx.kind === "free" ? sportLabel(sport) : ctx.title, sport: sportLabel(sport), track: points };
    const every = 8000;
    const t = Date.now();
    if (liveSent.current.phase === phase && t - liveSent.current.at < every) return;
    liveSent.current = { at: t, phase };
    showLiveNotification(st).catch(() => {});
  }, [ios, phase, distanceM, elapsedS, currentPace, avgPace, hr, ctx.kind, ctx.title, sport, points]);

  const signalStyle = {
    good: { label: `GPS ±${Math.round(lastFix?.acc ?? 0)} ม.`, cls: "bg-lime text-ink" },
    weak: { label: `GPS อ่อน ±${Math.round(lastFix?.acc ?? 0)} ม.`, cls: "bg-warn-dark text-ink" },
    lost: { label: phase === "idle" ? "กำลังหา GPS…" : "GPS ขาดหาย", cls: "bg-bad-dark text-white" },
  }[signal];

  const idle = phase === "idle" || phase === "starting";
  const types = typesFor(sport);
  const title = ctx.kind === "free" ? `${sportLabel(sport)}ส่วนตัว` : ctx.title;
  const typeText = workoutLabel(sport, runType);
  const chip = "flex min-h-11 items-center gap-2 rounded-full border border-line-2 bg-card px-4 text-sm font-semibold";

  return (
    <main className="fixed inset-0 flex flex-col overflow-hidden bg-ink text-paper">
      {/* map (or the big stats view) */}
      <div className="relative flex-1">
        {view === "map" ? (
          <LiveMap className="absolute inset-0" planned={planned} checkpoints={checkpoints} track={points} here={here} follow={!idle} />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-8 px-6 pt-16">
            <Stat muted={phase === "paused"} label="เวลา" value={duration(elapsedS)} big />
            <div className="flex flex-col items-center">
              <span className={`font-display text-[96px] font-bold leading-[0.9] tabular ${phase === "paused" ? "text-muted" : "text-lime"}`}>{(distanceM / 1000).toFixed(2)}</span>
              <span className="text-[11px] uppercase tracking-wide text-muted">ระยะทาง (กม.)</span>
            </div>
            <div className="grid w-full grid-cols-2 gap-4">
              <Stat muted={phase === "paused"} label="เพซตอนนี้ /กม." value={pace(currentPace)} />
              <Stat muted={phase === "paused"} label="เพซเฉลี่ย /กม." value={pace(avgPace)} />
            </div>
          </div>
        )}

        {/* top bar */}
        <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 bg-gradient-to-b from-ink/90 to-transparent px-3 pb-8 pt-[max(12px,env(safe-area-inset-top))]">
          {idle ? (
            <button type="button" onClick={() => setStep("choose")} aria-label="กลับไปเลือกกิจกรรม" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-ink/80 text-2xl">‹</button>
          ) : <span className="size-11 shrink-0" />}
          <button type="button" disabled={!idle} onClick={() => setSheet("target")} className="min-w-0 flex-1 text-center">
            <span className="block truncate text-[15px] font-semibold">{title}</span>
            <span className="block truncate text-xs text-soft">{sportLabel(sport)}{typeText ? ` · ${typeText}` : ""}{idle ? " ▾" : ""}</span>
          </button>
          <span role="status" className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${signalStyle.cls}`}>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{signalStyle.label}
          </span>
        </div>

        {(notice || error || !online) && (
          <div className="absolute inset-x-3 top-[calc(max(12px,env(safe-area-inset-top))+60px)] z-10 flex flex-col gap-2">
            {notice && idle && <div role="status" className="rounded-xl bg-[#2a1e0b]/95 px-3 py-2.5 text-[13px] text-[#ffd3a3]">{notice}</div>}
            {!online && <div role="status" className="rounded-xl bg-[#2a1e0b]/95 px-3 py-2.5 text-[13px] text-[#ffd3a3]">ออฟไลน์ เก็บไว้ในเครื่อง {queued} จุด จะส่งเองเมื่อออนไลน์</div>}
            {error && <div role="alert" className="rounded-xl bg-[#2a1212]/95 px-3 py-2.5 text-[13px] text-[#ffc2c2]">{error}</div>}
          </div>
        )}

        {!idle && (
          <button type="button" onClick={() => setView(view === "map" ? "stats" : "map")} className="absolute bottom-3 right-3 z-10 rounded-full bg-ink/90 px-4 py-2.5 text-[13px] font-semibold shadow-lg">
            {view === "map" ? "ดูตัวเลขใหญ่" : "ดูแผนที่"}
          </button>
        )}
      </div>

      {/* bottom panel */}
      <section className="relative z-10 flex flex-col gap-4 rounded-t-[28px] border-t border-line bg-ink-2 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
        {idle ? (
          <>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => setStep("choose")} className={chip}><SportIcon sport={sport} />{sportLabel(sport)}{typeText ? ` · ${typeText}` : ""} <span className="text-muted">เปลี่ยน</span></button>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {canHr && (
                <button type="button" onClick={pairHr} className={`flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] ${hrName ? "border-lime bg-lime-soft text-lime" : "border-line-2 text-soft"}`}>
                  <span aria-hidden="true">❤</span>{hrName ? `${hrName}${hr ? ` · ${hr}` : ""}` : "เชื่อมนาฬิกา / สายคาดอก"}
                </button>
              )}
            </div>

            {ctx.targetM ? <p className="text-center text-xs text-muted">{ctx.accumulate ? `สะสมแล้ว ${(ctx.priorM / 1000).toFixed(1)} / ` : "เป้าหมาย "}{(ctx.targetM / 1000).toFixed(1)} กม. · {ctx.subtitle}</p> : null}
            <div className="flex items-center justify-center">
              <button type="button" onClick={start} disabled={phase === "starting" || locked} aria-label={`เริ่ม${sportLabel(sport)}`}
                className="flex size-[88px] items-center justify-center rounded-full bg-lime font-display text-xl font-bold text-ink shadow-[0_0_0_8px_rgba(198,244,50,0.15)] disabled:opacity-60">
                {phase === "starting" ? "…" : "เริ่ม"}
              </button>
            </div>
            <p className="text-center text-[11px] leading-relaxed text-muted">
              เปิดหน้าจอค้างไว้ระหว่าง{sportLabel(sport)} เพื่อให้ GPS บันทึกต่อเนื่อง{!canVibrate ? " · เครื่องนี้สั่นจากเว็บไม่ได้ แจ้งทุก 1 กม. บนจอ" : ""}
            </p>
          </>
        ) : (
          <>
            {view === "map" && (
              <div className="grid grid-cols-3 items-end gap-2">
                <Stat muted={phase === "paused"} label="เวลา" value={duration(elapsedS)} />
                <div className="flex flex-col items-center">
                  <span className={`font-display text-5xl font-bold leading-none tabular ${phase === "paused" ? "text-muted" : "text-lime"}`}>{(distanceM / 1000).toFixed(2)}</span>
                  <span className="mt-1 text-[11px] uppercase tracking-wide text-muted">กม.</span>
                </div>
                <Stat muted={phase === "paused"} label="เพซ /กม." value={pace(currentPace)} />
              </div>
            )}
            {hrName && (
              <p className="-mt-1 text-center text-sm text-soft"><span aria-hidden="true" className="text-[#ff6b6b]">❤</span> {hr ?? "--"} bpm</p>
            )}
            {ctx.targetM ? (
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs text-muted">
                  <span>{ctx.accumulate ? "สะสมในงาน" : "เป้าหมาย"}</span>
                  <span>{(eventTotal / 1000).toFixed(2)} / {(ctx.targetM / 1000).toFixed(1)} กม.{eventTotal >= ctx.targetM ? " · ครบแล้ว" : ""}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded bg-line"><div className="h-full bg-lime" style={{ width: `${Math.min(100, (eventTotal / ctx.targetM) * 100)}%` }} /></div>
              </div>
            ) : null}
            {phase === "running" ? (
              <div className="flex justify-center">
                <button type="button" onClick={pause} aria-label="หยุดพัก" className="flex size-[76px] items-center justify-center rounded-full bg-lime text-ink">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                </button>
              </div>
            ) : (
              <>
                <p role="status" className="text-center text-[13px] text-[#ffd3a3]">{phase === "finishing" ? `กำลังส่งข้อมูลและคำนวณผล… (${queued} จุดค้างส่ง)` : "หยุดพักอยู่ เวลาและระยะทางหยุดนับ"}</p>
                <div className="flex items-center justify-center gap-6">
                  <button type="button" onClick={resume} disabled={phase === "finishing"} className="flex size-[76px] items-center justify-center rounded-full bg-lime font-display font-bold text-ink disabled:opacity-50">ต่อ</button>
                  <button type="button" onClick={finish} disabled={phase === "finishing"} className="flex size-[76px] items-center justify-center rounded-full border-2 border-bad-dark font-display font-bold text-[#ff8a8a] disabled:opacity-50">จบ</button>
                </div>
              </>
            )}
          </>
        )}
      </section>

      {/* step 1: choose what you're doing */}
      {idle && step === "choose" && (
        <div className="fixed inset-0 z-20 flex flex-col bg-ink text-paper">
          <header className="flex items-center gap-2 px-3 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
            <Link href="/app" aria-label="ปิด" className="flex size-11 items-center justify-center rounded-full bg-card text-xl">×</Link>
            <h1 className="flex-1 text-center font-display text-lg font-semibold">เลือกกิจกรรม</h1>
            <span className="size-11" />
          </header>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 pb-36">
            <section aria-labelledby="ch-sport">
              <h2 id="ch-sport" className="mb-2 text-sm font-semibold text-soft">กีฬา</h2>
              <div className="grid grid-cols-2 gap-2.5">
                {SPORTS.map((x) => (
                  <button key={x.id} type="button" aria-pressed={sport === x.id} onClick={() => chooseSport(x.id)}
                    className={`flex min-h-20 flex-col items-start justify-between rounded-2xl border-[1.5px] p-3.5 text-left ${sport === x.id ? "border-lime bg-lime text-ink" : "border-line bg-card"}`}>
                    <SportIcon sport={x.id} />
                    <span><span className="block font-display text-lg font-semibold leading-tight">{x.label}</span><span className="text-xs opacity-70">{x.en}</span></span>
                  </button>
                ))}
              </div>
            </section>
            <section aria-labelledby="ch-type">
              <h2 id="ch-type" className="mb-2 text-sm font-semibold text-soft">ประเภทการ{sportLabel(sport)}</h2>
              <div className="flex flex-col gap-2">
                {types.map((t) => (
                  <button key={t.id} type="button" aria-pressed={runType === t.id} onClick={() => chooseType(t.id)}
                    className={`flex min-h-14 items-center gap-3 rounded-2xl border-[1.5px] px-4 py-2.5 text-left ${runType === t.id ? "border-lime bg-lime-soft" : "border-line bg-card"}`}>
                    <span className="flex-1"><span className={`block font-semibold ${runType === t.id ? "text-lime" : ""}`}>{t.label}</span><span className="text-xs text-muted">{t.hint}</span></span>
                    <span aria-hidden="true" className={`flex size-6 items-center justify-center rounded-full border-2 ${runType === t.id ? "border-lime bg-lime text-ink" : "border-line-2"}`}>{runType === t.id ? "✓" : ""}</span>
                  </button>
                ))}
              </div>
            </section>
            {choices.length > 1 && (
              <section aria-labelledby="ch-target">
                <h2 id="ch-target" className="mb-2 text-sm font-semibold text-soft">บันทึกให้</h2>
                <div className="flex flex-col gap-2">
                  {choices.map((c) => (
                    <Link key={c.href} href={c.href} replace
                      className={`flex min-h-14 flex-col justify-center rounded-2xl border-[1.5px] px-4 py-2 ${c.href === ctx.href ? "border-lime bg-lime-soft" : "border-line bg-card"}`}>
                      <span className={`font-semibold ${c.href === ctx.href ? "text-lime" : ""}`}>{c.kind === "free" ? `${sportLabel(sport)}ส่วนตัว` : c.title}</span><span className="text-xs text-muted">{c.sub}</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            {notice && <p role="status" className="rounded-xl bg-[#2a1e0b] px-3 py-2.5 text-[13px] text-[#ffd3a3]">{notice}</p>}
          </div>
          <div className="fixed inset-x-0 bottom-0 border-t border-line bg-ink-2 px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
            <button type="button" disabled={!runType && types.length > 0} onClick={() => setStep("ready")}
              className="flex min-h-14 w-full items-center justify-center rounded-full bg-lime font-display text-lg font-semibold text-ink disabled:bg-line disabled:text-muted">
              {!runType && types.length > 0 ? `เลือกประเภทการ${sportLabel(sport)}ก่อน` : `ถัดไป · ${sportLabel(sport)}${typeText ? ` ${typeText}` : ""}`}
            </button>
          </div>
        </div>
      )}

      {/* pickers */}
      {sheet && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/60" onClick={() => setSheet(null)}>
          <div role="dialog" aria-modal="true" aria-label={sheet === "sport" ? "เลือกกีฬา" : sheet === "type" ? "เลือกประเภท" : "บันทึกให้"} onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80dvh] w-full flex-col gap-2 overflow-y-auto rounded-t-[28px] bg-ink-2 px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-3">
            <div className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-line-2" aria-hidden="true" />
            <h2 className="px-1 text-base font-semibold">{sheet === "sport" ? "เลือกกีฬา" : sheet === "type" ? `เลือกประเภทการ${sportLabel(sport)}` : "บันทึกให้"}</h2>
            {sheet === "type" && !runType && <p className="-mt-1 px-1 text-xs text-muted">เลือกก่อนเริ่ม ระบบจะบันทึกไว้ในประวัติและใช้วิเคราะห์การวิ่ง</p>}
            {sheet === "sport" && SPORTS.map((s) => (
              <button key={s.id} type="button" onClick={() => { chooseSport(s.id); setSheet(null); }}
                className={`flex min-h-14 items-center gap-3 rounded-2xl px-4 text-left ${sport === s.id ? "bg-lime text-ink" : "bg-card"}`}>
                <SportIcon sport={s.id} /><span className="flex-1 font-semibold">{s.label}</span><span className="text-xs opacity-70">{s.en}</span>
              </button>
            ))}
            {sheet === "type" && (
              <>
                {types.map((t) => (
                  <button key={t.id} type="button" onClick={() => { chooseType(t.id); setSheet(null); }}
                    className={`flex min-h-14 flex-col justify-center rounded-2xl px-4 text-left ${runType === t.id ? "bg-lime text-ink" : "bg-card"}`}>
                    <span className="font-semibold">{t.label}</span><span className="text-xs opacity-70">{t.hint}</span>
                  </button>
                ))}
              </>
            )}
            {sheet === "target" && (
              <>
                {choices.map((c) => (
                  <Link key={c.href} href={c.href} replace onClick={() => setSheet(null)}
                    className={`flex min-h-14 flex-col justify-center rounded-2xl px-4 ${c.href === ctx.href ? "bg-lime text-ink" : "bg-card"}`}>
                    <span className="font-semibold">{c.kind === "free" ? `${sportLabel(sport)}ส่วนตัว` : c.title}</span><span className="text-xs opacity-70">{c.sub}</span>
                  </Link>
                ))}
                <p className="px-1 pt-1 text-xs text-muted">งานที่ยังไม่ถึงช่วงเวลาวิ่ง จะเลือกได้เมื่อถึงวันงาน</p>
              </>
            )}
          </div>
        </div>
      )}

      {flash && (
        <div role="alert" className="fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-40 flex items-center gap-3 rounded-[20px] bg-lime px-4 py-3.5 text-ink shadow-2xl">
          <div><p className="font-display text-lg font-bold">{flash.title}</p><p className="text-[13px] font-medium">{flash.body}</p></div>
        </div>
      )}
    </main>
  );
}

function Stat({ label, value, unit, big, muted }: { label: string; value: string; unit?: string; big?: boolean; muted?: boolean }) {
  return (
    <div className="flex flex-col items-center">
      <span className={`font-display font-semibold leading-none tabular ${big ? "text-5xl" : "text-[28px]"} ${muted ? "text-muted" : ""}`}>{value}{unit && <span className="ml-1 text-sm font-normal text-muted">{unit}</span>}</span>
      <span className="mt-1 text-[11px] uppercase tracking-wide text-muted">{label}</span>
    </div>
  );
}

function SportIcon({ sport }: { sport: string }) {
  const common = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (sport === "walk") return <svg {...common}><circle cx="13" cy="4" r="2" /><path d="M10 21l2-6 3 3v3M12 15l1-5-3 2-1 3M13 10l3 3h3" /></svg>;
  if (sport === "trail_run") return <svg {...common}><path d="M3 20l6-9 4 5 3-4 5 8z" /><circle cx="16" cy="5" r="2" /></svg>;
  if (sport === "hike") return <svg {...common}><path d="M3 20l7-11 4 6 2-3 5 8z" /><path d="M10 9V4" /></svg>;
  return <svg {...common}><circle cx="15" cy="4" r="2" /><path d="M6 21l3-6 3 2 1 4M9 15l2-6 4 2 3 3M11 9L7 10l-2 3" /></svg>;
}
