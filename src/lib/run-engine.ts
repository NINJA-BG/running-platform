// Server-side GPS rules. Pure functions: the official distance and time come only from here,
// never from numbers the phone sends.
import { haversine } from "@/lib/gps";
import type { LatLng, StoredPoint, Checkpoint } from "@/lib/db/types";

export const SERVER_MAX_ACCURACY_M = 50;
export const SERVER_MAX_SPEED_MPS = 8;
export const MAX_BATCH = 500;

export type IncomingPoint = { seq: number; t: number; lat: number; lng: number; acc: number | null; seg: number };

export type IngestState = {
  startedAtMs: number;
  lastSeq: number;
  lastValid: { g: number; t: number; la: number; lo: number } | null;
  distanceM: number;
  movingSeconds: number;
  maxGapSeconds: number;
  validPoints: number;
  totalPoints: number;
};

export type IngestOutcome = { state: IngestState; stored: StoredPoint[]; accepted: number };

export function parseBatch(raw: unknown): IncomingPoint[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_BATCH) return null;
  const out: IncomingPoint[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const p = r as Record<string, unknown>;
    const seq = Number(p.seq), t = Number(p.t), lat = Number(p.lat), lng = Number(p.lng);
    if (!Number.isInteger(seq) || seq < 1 || !Number.isFinite(t) || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const acc = p.acc === null || p.acc === undefined || !Number.isFinite(Number(p.acc)) ? null : Number(p.acc);
    const seg = Math.max(1, Math.floor(Number(p.seg) || 1));
    out.push({ seq, t, lat, lng, acc, seg });
  }
  return out.sort((a, b) => a.seq - b.seq);
}

// Validate points in order and update running totals. Points with seq <= lastSeq were already stored.
export function ingest(state: IngestState, points: IncomingPoint[], nowMs: number): IngestOutcome {
  const s: IngestState = { ...state };
  const stored: StoredPoint[] = [];
  for (const p of points) {
    if (p.seq <= s.lastSeq) continue;
    let valid = true;
    let reason: string | null = null;
    if (p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) {
      valid = false; reason = "coords";
    } else if (p.t > nowMs + 2 * 60e3) {
      valid = false; reason = "future";
    } else if (p.t < s.startedAtMs - 60e3) {
      valid = false; reason = "before_start";
    } else if (p.acc === null || p.acc > SERVER_MAX_ACCURACY_M) {
      valid = false; reason = "accuracy";
    } else if (s.lastValid && s.lastValid.g === p.seg) {
      const dt = (p.t - s.lastValid.t) / 1000;
      const dd = haversine({ lat: s.lastValid.la, lng: s.lastValid.lo }, p);
      if (dt <= 0) { valid = false; reason = "time_order"; }
      else if (dd / dt > SERVER_MAX_SPEED_MPS) { valid = false; reason = "speed"; }
      else {
        s.distanceM += dd;
        s.movingSeconds += dt;
        s.maxGapSeconds = Math.max(s.maxGapSeconds, dt);
      }
    }
    if (valid) {
      s.lastValid = { g: p.seg, t: p.t, la: p.lat, lo: p.lng };
      s.validPoints++;
    }
    s.totalPoints++;
    s.lastSeq = p.seq;
    stored.push({ s: p.seq, t: p.t, la: p.lat, lo: p.lng, a: p.acc, g: p.seg, v: valid, r: reason });
  }
  return { state: s, stored, accepted: stored.length };
}

export function finishFlags(i: { totalPoints: number; validPoints: number; maxGapSeconds: number; distanceM: number }): string[] {
  const flags: string[] = [];
  if (i.totalPoints > 0 && (i.totalPoints - i.validPoints) / i.totalPoints > 0.2) flags.push("low_quality");
  if (i.maxGapSeconds > 120) flags.push("gps_gap");
  if (i.distanceM < 100) flags.push("too_short");
  return flags;
}

// Valid points as a line, in time order.
export function validLine(points: StoredPoint[]): (LatLng & { t: number; g: number })[] {
  return points.filter((p) => p.v).sort((a, b) => a.t - b.t).map((p) => ({ lat: p.la, lng: p.lo, t: p.t, g: p.g }));
}

// Per-km split seconds, using only movement inside the same pause segment.
export function splits(line: (LatLng & { t: number; g: number })[]): number[] {
  const out: number[] = [];
  let cd = 0, ct = 0, lastMark = 0, k = 1;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    if (a.g !== b.g) continue;
    cd += haversine(a, b);
    ct += (b.t - a.t) / 1000;
    while (cd >= k * 1000) {
      out.push(Math.round(ct - lastMark));
      lastMark = ct;
      k++;
    }
  }
  return out;
}

// Douglas–Peucker in metres (local equirectangular projection).
export function simplify(path: LatLng[], toleranceM = 3): LatLng[] {
  if (path.length <= 2) return path.slice();
  const lat0 = (path[0].lat * Math.PI) / 180;
  const xy = path.map((p) => ({ x: p.lng * 111320 * Math.cos(lat0), y: p.lat * 110540 }));
  const keep = new Uint8Array(path.length);
  keep[0] = keep[path.length - 1] = 1;
  const stack: [number, number][] = [[0, path.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0, idx = -1;
    const A = xy[s], B = xy[e];
    const dx = B.x - A.x, dy = B.y - A.y;
    const len2 = dx * dx + dy * dy;
    for (let i = s + 1; i < e; i++) {
      const P = xy[i];
      let d: number;
      if (len2 === 0) d = Math.hypot(P.x - A.x, P.y - A.y);
      else {
        const u = Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2));
        d = Math.hypot(P.x - (A.x + u * dx), P.y - (A.y + u * dy));
      }
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (idx > 0 && maxD > toleranceM) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return path.filter((_, i) => keep[i]);
}

export function lineLength(path: LatLng[]): number {
  let d = 0;
  for (let i = 1; i < path.length; i++) d += haversine(path[i - 1], path[i]);
  return d;
}

// Cut `cutM` metres from both ends so other people cannot see where the runner lives.
export function trimEnds(path: LatLng[], cutM = 200): LatLng[] | null {
  const total = lineLength(path);
  if (total <= cutM * 3) return null;
  return subLine(path, cutM, total - cutM);
}

function subLine(path: LatLng[], fromM: number, toM: number): LatLng[] | null {
  const out: LatLng[] = [];
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const d = haversine(a, b);
    const segStart = acc, segEnd = acc + d;
    const lerp = (m: number) => {
      const u = d === 0 ? 0 : (m - segStart) / d;
      return { lat: a.lat + (b.lat - a.lat) * u, lng: a.lng + (b.lng - a.lng) * u };
    };
    if (segEnd >= fromM && segStart <= toM) {
      if (!out.length) out.push(fromM > segStart ? lerp(fromM) : a);
      if (toM < segEnd) { out.push(lerp(toM)); break; }
      out.push(b);
    }
    acc = segEnd;
  }
  return out.length >= 2 ? out : null;
}

export function passedCheckpoints(line: LatLng[], cps: Checkpoint[]): number[] {
  return cps.filter((c) => line.some((p) => haversine(p, c) <= c.radius_m)).map((c) => c.seq);
}

export function ageGroup(birth: string | null, at: string): string {
  if (!birth) return "ไม่ระบุ";
  const b = new Date(birth + "T00:00:00Z");
  const d = new Date(at);
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  const m = d.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && d.getUTCDate() < b.getUTCDate())) age--;
  if (age < 18) return "ต่ำกว่า 18";
  if (age < 30) return "18–29";
  if (age < 40) return "30–39";
  if (age < 50) return "40–49";
  if (age < 60) return "50–59";
  return "60+";
}

export const ALLOWED_MOVES = [
  "draft>pending_approval", "pending_approval>draft",
  "published>registration_closed", "registration_closed>published",
  "ongoing>completed", "completed>archived",
];

// Time-based status for an event (same rules as the scheduled job).
export function timedStatus(e: { status: string; start_at: string; end_at: string; reg_end_at: string }, now: number): string {
  const t = (s: string) => Date.parse(s);
  if (["published", "registration_closed", "ongoing"].includes(e.status) && now > t(e.end_at)) return "completed";
  if (["published", "registration_closed"].includes(e.status) && now >= t(e.start_at)) return "ongoing";
  if (e.status === "published" && now > t(e.reg_end_at)) return "registration_closed";
  return e.status;
}

export function genCode(len = 4, rand: () => number = Math.random) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < len; i++) s += chars[Math.floor(rand() * chars.length)];
  return s;
}
