// Client-side GPS helpers. These numbers are only for the live display;
// the official distance is always recomputed on the server from stored points.

export type GpsPoint = { seq: number; t: number; lat: number; lng: number; acc: number; seg: number; alt?: number | null; hr?: number | null };

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const MAX_ACCURACY_M = 30; // display filter; server accepts up to 50 m
export const MAX_SPEED_MPS = 8; // faster than a world-class 1500 m runner for long stretches
export const MIN_INTERVAL_MS = 3000;

export type Verdict = { ok: true } | { ok: false; reason: "accuracy" | "speed" | "time" | "too_soon" };

// Decide whether a new fix is used for the live numbers (all fixes are still sent to the server).
export function judgePoint(prev: GpsPoint | null, next: GpsPoint): Verdict {
  if (!Number.isFinite(next.acc) || next.acc > MAX_ACCURACY_M) return { ok: false, reason: "accuracy" };
  if (!prev || prev.seg !== next.seg) return { ok: true };
  const dt = (next.t - prev.t) / 1000;
  if (dt <= 0) return { ok: false, reason: "time" };
  if (dt * 1000 < MIN_INTERVAL_MS - 250) return { ok: false, reason: "too_soon" };
  if (haversine(prev, next) / dt > MAX_SPEED_MPS) return { ok: false, reason: "speed" };
  return { ok: true };
}

export type LiveStats = { distanceM: number; movingSeconds: number; lastKmSplitSeconds: number | null; kmCount: number };

// Accumulate distance/time over accepted points, never across pause segments.
export function liveStats(points: GpsPoint[]): LiveStats {
  let distanceM = 0;
  let movingSeconds = 0;
  let kmCount = 0;
  let kmStartTime = 0;
  let lastKmSplitSeconds: number | null = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a.seg !== b.seg) continue;
    distanceM += haversine(a, b);
    movingSeconds += (b.t - a.t) / 1000;
    if (Math.floor(distanceM / 1000) > kmCount) {
      kmCount = Math.floor(distanceM / 1000);
      lastKmSplitSeconds = movingSeconds - kmStartTime;
      kmStartTime = movingSeconds;
    }
  }
  return { distanceM, movingSeconds, lastKmSplitSeconds, kmCount };
}

// Pace over the last `windowM` metres, for "current pace".
export function recentPace(points: GpsPoint[], windowM = 200): number | null {
  let d = 0;
  let t = 0;
  for (let i = points.length - 1; i > 0 && d < windowM; i--) {
    const a = points[i - 1];
    const b = points[i];
    if (a.seg !== b.seg) break;
    d += haversine(a, b);
    t += (b.t - a.t) / 1000;
  }
  if (d < 30 || t <= 0) return null;
  return t / (d / 1000);
}

export type SignalLevel = "good" | "weak" | "lost";
export function signalLevel(lastFixAt: number | null, lastAcc: number | null, now: number): SignalLevel {
  if (!lastFixAt || now - lastFixAt > 15000) return "lost";
  if (lastAcc === null || lastAcc > 20) return "weak";
  return "good";
}
