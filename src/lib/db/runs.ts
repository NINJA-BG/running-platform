import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/firebase/admin";
import { C, col, ref, getDoc, list, newId, nowIso, fail, audit, pairId, txGet, type WithId } from "./core";
import { getProfile, isFriend, notify, profileMap, type Actor } from "./users";
import { getEvent, getRoute, isEventStaff, canSeeEvent } from "./events";
import { isSport, validWorkout, type SportId } from "@/lib/sports";
import { ageGroup, elevGain, finishFlags, ingest, parseBatch, passedCheckpoints, simplify, splitRows, splits, timedStatus, trimEnds, validLine, type IngestState } from "@/lib/run-engine";
import { ACHIEVEMENTS, type EventDoc, type GroupMember, type GroupPhoto, type PhotoTag, type LatLng, type Profile, type RaceResult, type Registration, type RunPhoto, type RunSession, type StoredPoint } from "./types";

export type SessionRow = WithId<RunSession>;
const CHUNK_MAX = 800;
const chunkId = (n: number) => String(n).padStart(4, "0");
const chunksOf = (sid: string) => ref(C.sessions, sid).collection(C.chunks);

export const getSession = (id: string) => getDoc<RunSession>(C.sessions, id);

export async function activeSession(uid: string) {
  const rows = await list<RunSession>(col(C.sessions).where("user_id", "==", uid).where("status", "in", ["active", "paused"]));
  return rows.sort((a, b) => b.started_at.localeCompare(a.started_at))[0] ?? null;
}

export async function startSession(actor: Actor, opts: { registrationId: string | null; groupId: string | null; client: string | null; sport?: string | null; runType?: string | null; appointmentId?: string | null }) {
  const regId = opts.registrationId || null;
  const groupId = opts.groupId || null;
  const open = await list<RunSession>(col(C.sessions).where("user_id", "==", actor.id).where("status", "in", ["active", "paused"]));
  const same = open.filter((s) => s.registration_id === regId && s.group_id === groupId).sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  const sport: SportId = isSport(opts.sport) ? opts.sport : "run";
  const runType = validWorkout(sport, opts.runType);
  if (same) {
    if (same.sport !== sport || same.run_type !== runType) await ref(C.sessions, same.id).update({ sport, run_type: runType });
    return same.id;
  }

  let eventId: string | null = null;
  let distanceId: string | null = null;
  if (regId) {
    const r = await getDoc<Registration>(C.registrations, regId);
    if (!r || r.user_id !== actor.id || r.status !== "registered") fail("REGISTRATION_NOT_FOUND");
    const e = await getEvent(r!.event_id);
    const now = Date.now();
    const status = e ? timedStatus(e, now) : "";
    const early = e?.event_type === "onsite" ? 120 * 60e3 : 0;
    if (!e || !["published", "registration_closed", "ongoing"].includes(status) || now < Date.parse(e.start_at) - early || now > Date.parse(e.end_at)) fail("EVENT_NOT_RUNNING");
    eventId = r!.event_id;
    distanceId = r!.distance_id;
  }
  if (groupId && !(await ref(C.groupMembers, pairId(groupId, actor.id)).get()).exists) fail("NOT_GROUP_MEMBER");
  // Running for a crew day / appointment you signed up for (or posted): results show on that day.
  let appointmentId: string | null = null;
  if (opts.appointmentId) {
    const a = await getDoc<{ owner_id: string; start_at: string }>(C.appointments, opts.appointmentId);
    const t = a ? Date.parse(a.start_at) : NaN;
    const signed = a && (a.owner_id === actor.id || (await ref(C.invites, pairId(opts.appointmentId, actor.id)).get()).exists);
    if (signed && Date.now() >= t - 3 * 3600e3 && Date.now() <= t + 10 * 3600e3) appointmentId = opts.appointmentId;
  }

  const now = nowIso();
  const batch = db().batch();
  for (const s of open) batch.update(ref(C.sessions, s.id), { status: "abandoned", finished_at: now });
  const id = newId();
  batch.set(ref(C.sessions, id), {
    user_id: actor.id, registration_id: regId, event_id: eventId, distance_id: distanceId, group_id: groupId,
    sport, run_type: runType, status: "active", started_at: now, finished_at: null, distance_m: 0, moving_seconds: 0, elapsed_seconds: 0,
    valid_points: 0, total_points: 0, last_seq: 0, max_gap_seconds: 0, flags: [], last_valid: null, last_valid_t: null,
    chunk_no: 0, chunk_len: 0, path: null, splits: [], checkpoints_passed: [], feel: null, note: null,
    client_info: opts.client?.slice(0, 200) ?? null, created_at: now, appointment_id: appointmentId,
  } satisfies RunSession);
  await batch.commit();
  return id;
}

// Import a run recorded on a watch / another app (GPX, TCX, FIT parsed on the phone).
// Every point goes through the same server checks as live GPS. Gaps over 60 s count as pauses.
// Runs counted toward an event are flagged "imported" so the organizer checks them before they're verified.
export async function importRun(actor: Actor, input: { points: unknown; sport?: string | null; registrationId?: string | null; source?: string | null; dedupeKey?: string | null; name?: string | null }) {
  const raw = Array.isArray(input.points) ? input.points : [];
  if (raw.length < 2 || raw.length > 20000) fail("BAD_FILE");
  type P = { t: number; lat: number; lng: number; alt: number | null; hr: number | null };
  const pts: P[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const t = Number(r?.t), lat = Number(r?.lat), lng = Number(r?.lng);
    if (!Number.isFinite(t) || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    pts.push({ t, lat, lng, alt: r.alt === null || r.alt === undefined ? null : Number(r.alt), hr: r.hr === null || r.hr === undefined ? null : Number(r.hr) });
  }
  pts.sort((a, b) => a.t - b.t);
  if (pts.length < 2) fail("BAD_FILE");
  const start = pts[0].t, end = pts[pts.length - 1].t, now = Date.now();
  if (end > now + 5 * 60e3) fail("BAD_FILE");
  if (start < now - 366 * 86400e3) fail("IMPORT_TOO_OLD");
  if (end - start > 24 * 3600e3) fail("IMPORT_TOO_LONG");

  // Same file twice → same id.
  const id = "imp-" + createHash("sha256").update(input.dedupeKey ? `${actor.id}:${input.dedupeKey}` : `${actor.id}:${start}:${end}:${pts.length}`).digest("hex").slice(0, 24);
  if ((await ref(C.sessions, id).get()).exists) fail("ALREADY_IMPORTED");

  let eventId: string | null = null, distanceId: string | null = null;
  const regId = input.registrationId || null;
  if (regId) {
    const r = await getDoc<Registration>(C.registrations, regId);
    if (!r || r.user_id !== actor.id || r.status !== "registered") fail("REGISTRATION_NOT_FOUND");
    const e = await getEvent(r!.event_id);
    const early = e?.event_type === "onsite" ? 120 * 60e3 : 0;
    if (!e || !["published", "registration_closed", "ongoing", "completed"].includes(e.status) || start < Date.parse(e.start_at) - early || start > Date.parse(e.end_at)) fail("IMPORT_OUTSIDE_EVENT");
    if (now > Date.parse(e!.end_at) + 7 * 86400e3) fail("IMPORT_OUTSIDE_EVENT");
    eventId = r!.event_id; distanceId = r!.distance_id;
  }

  let seg = 1;
  const incoming = pts.map((p, i) => {
    if (i && p.t - pts[i - 1].t > 60e3) seg++;
    return { seq: i + 1, t: p.t, lat: p.lat, lng: p.lng, acc: 5, seg, alt: p.alt, hr: p.hr };
  });
  const state: IngestState = { startedAtMs: start, lastSeq: 0, lastValid: null, distanceM: 0, movingSeconds: 0, maxGapSeconds: 0, validPoints: 0, totalPoints: 0 };
  // parseBatch caps at MAX_BATCH; validate in slices so sensors are cleaned the same way as live points.
  let st = state;
  const stored: StoredPoint[] = [];
  for (let i = 0; i < incoming.length; i += 500) {
    const out = ingest(st, parseBatch(incoming.slice(i, i + 500)) ?? [], now);
    st = out.state;
    stored.push(...out.stored);
  }
  const sport: SportId = isSport(input.sport) ? input.sport : "run";
  const startedAt = new Date(start).toISOString();
  const batch = db().batch();
  batch.set(ref(C.sessions, id), {
    user_id: actor.id, registration_id: regId, event_id: eventId, distance_id: distanceId, group_id: null,
    sport, run_type: null, status: "active", started_at: startedAt, finished_at: null,
    distance_m: Math.round(st.distanceM * 10) / 10, moving_seconds: Math.round(st.movingSeconds), elapsed_seconds: Math.round((end - start) / 1000),
    valid_points: st.validPoints, total_points: st.totalPoints, last_seq: st.lastSeq, max_gap_seconds: Math.round(st.maxGapSeconds),
    flags: [], last_valid: st.lastValid, last_valid_t: st.lastValid?.t ?? null,
    chunk_no: Math.max(0, Math.ceil(stored.length / CHUNK_MAX) - 1), chunk_len: stored.length % CHUNK_MAX || CHUNK_MAX,
    path: null, splits: [], checkpoints_passed: [], feel: null, note: input.name ? String(input.name).slice(0, 200) : null,
    client_info: `import:${String(input.source ?? "file").slice(0, 40)}`, created_at: nowIso(),
  } satisfies RunSession);
  for (let i = 0, n = 0; i < stored.length; i += CHUNK_MAX, n++) batch.set(chunksOf(id).doc(chunkId(n)), { points: stored.slice(i, i + CHUNK_MAX) });
  await batch.commit();
  // Runs counted toward an event are marked for the organizer to check.
  await finishSession(actor, id, regId ? ["imported"] : []);
  return { id };
}

export async function ingestBatch(actor: Actor, sessionId: string, raw: unknown) {
  const points = parseBatch(raw);
  if (!points) fail("BAD_BATCH");
  const sRef = ref(C.sessions, sessionId);
  return db().runTransaction(async (tx) => {
    const s = await txGet<RunSession>(tx, sRef);
    if (!s || s.user_id !== actor.id) fail("SESSION_NOT_FOUND");
    if (s!.status === "finished" || s!.status === "abandoned") fail("SESSION_CLOSED");
    const cRef = chunksOf(sessionId).doc(chunkId(s!.chunk_no));
    const cur = await txGet<{ points: StoredPoint[] }>(tx, cRef);
    const state: IngestState = {
      startedAtMs: Date.parse(s!.started_at), lastSeq: s!.last_seq, lastValid: s!.last_valid,
      distanceM: s!.distance_m, movingSeconds: s!.moving_seconds, maxGapSeconds: s!.max_gap_seconds,
      validPoints: s!.valid_points, totalPoints: s!.total_points,
    };
    const out = ingest(state, points!, Date.now());
    let chunkNo = s!.chunk_no;
    let buf = [...(cur?.points ?? [])];
    let pending = out.stored;
    while (pending.length) {
      const room = CHUNK_MAX - buf.length;
      buf.push(...pending.slice(0, room));
      pending = pending.slice(room);
      tx.set(chunksOf(sessionId).doc(chunkId(chunkNo)), { points: buf });
      if (pending.length) { chunkNo++; buf = []; }
    }
    const st = out.state;
    tx.update(sRef, {
      last_seq: st.lastSeq, last_valid: st.lastValid, last_valid_t: st.lastValid?.t ?? null,
      distance_m: Math.round(st.distanceM * 10) / 10, moving_seconds: Math.round(st.movingSeconds),
      max_gap_seconds: Math.round(st.maxGapSeconds), valid_points: st.validPoints, total_points: st.totalPoints,
      chunk_no: chunkNo, chunk_len: buf.length,
      elapsed_seconds: Math.round((Date.now() - Date.parse(s!.started_at)) / 1000),
    });
    return { accepted: out.accepted, last_seq: st.lastSeq, distance_m: Math.round(st.distanceM * 10) / 10, moving_seconds: Math.round(st.movingSeconds), valid_points: st.validPoints };
  });
}

export async function setPaused(actor: Actor, sessionId: string, paused: boolean) {
  const sRef = ref(C.sessions, sessionId);
  await db().runTransaction(async (tx) => {
    const s = await txGet<RunSession>(tx, sRef);
    if (!s || s.user_id !== actor.id || !["active", "paused"].includes(s.status)) fail("SESSION_NOT_FOUND");
    tx.update(sRef, { status: paused ? "paused" : "active" });
  });
}

export async function loadPoints(sessionId: string): Promise<StoredPoint[]> {
  const s = await chunksOf(sessionId).get();
  return s.docs.sort((a, b) => a.id.localeCompare(b.id)).flatMap((d) => (d.data() as { points: StoredPoint[] }).points ?? []);
}

export async function finishSession(actor: Actor, sessionId: string, extraFlags: string[] = []) {
  const s = await getSession(sessionId);
  if (!s || s.user_id !== actor.id) fail("SESSION_NOT_FOUND");
  if (s!.status === "finished") return { id: s!.id, already: true };
  if (s!.status === "abandoned") fail("SESSION_CLOSED");

  const points = await loadPoints(sessionId);
  const line = validLine(points);
  const flags = [...finishFlags({ totalPoints: s!.total_points, validPoints: s!.valid_points, maxGapSeconds: s!.max_gap_seconds, distanceM: s!.distance_m }), ...extraFlags];

  let passed: number[] = [];
  if (s!.registration_id && s!.distance_id) {
    const e = await getEvent(s!.event_id);
    if (e?.event_type === "onsite") {
      const route = await getRoute(s!.distance_id);
      if (route && route.checkpoints.length) {
        passed = passedCheckpoints(line, route.checkpoints);
        if (passed.length < route.checkpoints.length) flags.push("missed_checkpoint");
      }
    }
  }
  const finishedAt = line.length ? new Date(line[line.length - 1].t).toISOString() : nowIso();
  const path = line.length >= 2 ? simplify(line.map(({ lat, lng }) => ({ lat, lng })), 3) : null;
  const hrs = line.map((p) => p.h).filter((h): h is number => typeof h === "number");
  await ref(C.sessions, sessionId).update({
    status: "finished", finished_at: finishedAt, flags, path, splits: splits(line), checkpoints_passed: passed,
    split_rows: splitRows(line), elev_gain: elevGain(line),
    avg_hr: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null, max_hr: hrs.length ? Math.max(...hrs) : null,
    elapsed_seconds: Math.max(0, Math.round((Date.parse(finishedAt) - Date.parse(s!.started_at)) / 1000)),
  });
  if (s!.registration_id) await recomputeResult(s!.registration_id);
  await awardAchievements(s!.user_id);
  return { id: sessionId, distance_m: s!.distance_m, moving_seconds: s!.moving_seconds, flags };
}

export async function recomputeResult(registrationId: string) {
  const r = await getDoc<Registration>(C.registrations, registrationId);
  if (!r || r.status !== "registered") return;
  const e = await getEvent(r.event_id);
  const d = e?.distances.find((x) => x.id === r.distance_id);
  if (!e || !d) return;
  const old = await getDoc<RaceResult>(C.results, registrationId);
  const sessions = (await list<RunSession>(col(C.sessions).where("registration_id", "==", registrationId))).filter((s) => s.status === "finished");
  const start = Date.parse(e.start_at), end = Date.parse(e.end_at);
  const inWindow = (s: RunSession, earlyMs = 0) => Date.parse(s.started_at) >= start - earlyMs && Date.parse(s.started_at) <= end;

  let dist = 0, time: number | null = 0, best: string | null = null, flags: string[] = [], completed = false;
  if (e.competition_type === "distance") {
    const counted = sessions.filter((s) => inWindow(s) && !s.flags.includes("too_short"));
    dist = counted.reduce((a, s) => a + s.distance_m, 0);
    time = counted.reduce((a, s) => a + s.moving_seconds, 0);
    flags = [...new Set(counted.flatMap((s) => s.flags))];
    completed = dist >= d.distance_m;
  } else {
    const ok = sessions
      .filter((s) => s.distance_m >= d.distance_m * 0.98 && !s.flags.includes("missed_checkpoint") && inWindow(s, 2 * 3600e3) && (!d.cutoff_seconds || s.moving_seconds <= d.cutoff_seconds))
      .sort((a, b) => a.moving_seconds - b.moving_seconds)[0];
    const b = ok ?? sessions.sort((x, y) => y.distance_m - x.distance_m)[0];
    if (!b) return;
    dist = b.distance_m; time = b.moving_seconds; best = b.id; flags = [...b.flags]; completed = Boolean(ok);
    if (!ok && !b.flags.includes("missed_checkpoint") && b.distance_m < d.distance_m * 0.98) flags.push("incomplete");
  }
  dist = Math.round(dist * 10) / 10;
  let status: RaceResult["status"] = flags.length === 0 ? "verified" : "pending";
  if (old?.verified_by && old.best_session_id === best && old.distance_m === dist) status = old.status;
  const keepReview = old && old.status === status;
  await ref(C.results, registrationId).set({
    registration_id: registrationId, event_id: r.event_id, distance_id: r.distance_id, user_id: r.user_id, best_session_id: best,
    distance_m: dist, elapsed_seconds: time, avg_pace_s: dist > 0 && time !== null ? Math.round((time / (dist / 1000)) * 10) / 10 : null,
    completed, status, flags, reject_reason: keepReview ? old!.reject_reason : null,
    verified_by: keepReview ? old!.verified_by : null, verified_at: keepReview ? old!.verified_at : null, updated_at: nowIso(),
  } satisfies RaceResult);

  if (completed && !old?.completed) {
    await notify(r.user_id, "goal", `ครบเป้าหมายแล้ว: ${e.name}`, `${d.label}${status === "pending" ? " · รอผู้จัดตรวจสอบผล" : " · ผลผ่านการตรวจแล้ว"}`, `/events/${e.id}/leaderboard`);
  }
}

export async function verifyResult(actor: Actor, resultId: string, status: RaceResult["status"], reason: string | null) {
  const rr = await getDoc<RaceResult>(C.results, resultId);
  if (!rr) fail("NOT_FOUND");
  const e = await getEvent(rr!.event_id);
  if (!e || !(await isEventStaff(actor, e))) fail("FORBIDDEN");
  if (status === "rejected" && !(reason ?? "").trim()) fail("REASON_REQUIRED");
  await ref(C.results, resultId).update({ status, reject_reason: status === "rejected" ? reason : null, verified_by: actor.id, verified_at: nowIso(), updated_at: nowIso() });
  await audit(actor.id, `result.${status}`, "race_results", resultId, { reason });
  await notify(rr!.user_id, "result",
    status === "verified" ? "ผลของคุณผ่านการตรวจแล้ว" : status === "rejected" ? "ผลของคุณไม่ผ่านการตรวจ" : "ผลของคุณกลับไปรอตรวจ",
    e!.name + (reason ? ` · ${reason}` : ""), `/events/${e!.id}/leaderboard`);
  if (status === "verified") await awardAchievements(rr!.user_id);
}

export async function awardAchievements(uid: string) {
  const sessions = (await list<RunSession>(col(C.sessions).where("user_id", "==", uid))).filter((s) => s.status === "finished");
  const total = sessions.reduce((a, s) => a + s.distance_m, 0);
  const early = sessions.filter((s) => s.distance_m >= 1000 && (new Date(s.started_at).getUTCHours() + 7) % 24 < 6).length;
  const finisher = (await list<RaceResult>(col(C.results).where("user_id", "==", uid))).some((r) => r.completed && r.status === "verified");
  const earned: Record<string, boolean> = {
    first_run: sessions.some((s) => s.distance_m >= 1000),
    run_10k: sessions.some((s) => s.distance_m >= 10000),
    run_half: sessions.some((s) => s.distance_m >= 21097),
    total_100k: total >= 100000,
    total_500k: total >= 500000,
    early_bird: early >= 10,
    finisher,
  };
  const codes = ACHIEVEMENTS.map((a) => a.code).filter((c) => earned[c]);
  const refs = codes.map((c) => ref(C.userAchievements, pairId(uid, c)));
  if (!refs.length) return;
  const snaps = await db().getAll(...refs);
  const batch = db().batch();
  let n = 0;
  snaps.forEach((s, i) => {
    if (!s.exists) { batch.set(refs[i], { user_id: uid, code: codes[i], earned_at: nowIso() }); n++; }
  });
  if (n) await batch.commit();
}

export async function userAchievements(uid: string) {
  const rows = await list<{ code: string; earned_at: string }>(col(C.userAchievements).where("user_id", "==", uid));
  const got = new Map(rows.map((r) => [r.code, r.earned_at]));
  return ACHIEVEMENTS.map((a) => ({ ...a, earned_at: got.get(a.code) ?? null }));
}

// ---------- viewing ----------
export async function canViewSession(actor: Actor | null, s: SessionRow) {
  if (actor && (s.user_id === actor.id || actor.role === "admin")) return true;
  if (actor && s.event_id) {
    const e = await getEvent(s.event_id);
    if (e && (await isEventStaff(actor, e))) return true;
  }
  if (actor && s.group_id && (await ref(C.groupMembers, pairId(s.group_id, actor.id)).get()).exists) return true;
  if (s.status !== "finished") return false;
  const p = await getProfile(s.user_id);
  if (p?.is_public ?? true) return true;
  return isFriend(actor?.id, s.user_id);
}

// Other people see the route without the first and last 200 m when the owner asks for it.
export async function sessionRouteFor(actor: Actor | null, s: SessionRow, owner?: Profile | null): Promise<LatLng[] | null> {
  let path = s.path;
  if (!path) {
    const line = validLine(await loadPoints(s.id));
    path = line.length >= 2 ? line.map(({ lat, lng }) => ({ lat, lng })) : null;
  }
  if (!path) return null;
  if (actor?.id !== s.user_id) {
    const p = owner ?? (await getProfile(s.user_id));
    if (p?.trim_route ?? true) return trimEnds(path, 200);
  }
  return path;
}

export async function mySessions(uid: string, limit = 50) {
  return list<RunSession>(col(C.sessions).where("user_id", "==", uid).where("status", "==", "finished").orderBy("started_at", "desc").limit(limit));
}

export async function finishedSessionsOf(uid: string) {
  return list<RunSession>(col(C.sessions).where("user_id", "==", uid).where("status", "==", "finished"));
}

const BKK = 7 * 3600e3;
function bangkokWeekStart(now: number) {
  const local = new Date(now + BKK);
  const dow = (local.getUTCDay() + 6) % 7; // Monday = 0
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dow);
  return startLocal - BKK;
}

export async function runnerStats(uid: string) {
  const [sessions, regs] = await Promise.all([
    finishedSessionsOf(uid),
    list<Registration>(col(C.registrations).where("user_id", "==", uid).where("status", "==", "registered")),
  ]);
  const now = Date.now();
  const ws = bangkokWeekStart(now);
  const days = [0, 0, 0, 0, 0, 0, 0];
  let week = 0, prev = 0;
  for (const s of sessions) {
    const t = Date.parse(s.started_at);
    if (t >= ws) {
      week += s.distance_m;
      days[(new Date(t + BKK).getUTCDay() + 6) % 7] += s.distance_m;
    } else if (t >= ws - 28 * 86400e3) prev += s.distance_m;
  }
  return {
    events: regs.length,
    sessions: sessions.length,
    distance_m: sessions.reduce((a, s) => a + s.distance_m, 0),
    moving_seconds: sessions.reduce((a, s) => a + s.moving_seconds, 0),
    week_distance_m: week,
    prev4_week_avg_m: prev / 4,
    week_days: days,
  };
}

export async function monthDistance(uid: string) {
  const local = new Date(Date.now() + BKK);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - BKK;
  const sessions = await finishedSessionsOf(uid);
  return sessions.filter((s) => Date.parse(s.started_at) >= start).reduce((a, s) => a + s.distance_m, 0);
}

// ---------- leaderboard ----------
export type LeaderRow = {
  rank: number; user_id: string; display_name: string; avatar_url: string | null; gender: string | null; age_group: string;
  distance_id: string; distance_label: string; distance_m: number; elapsed_seconds: number | null; avg_pace_s: number | null; status: string;
};

export async function leaderboard(actor: Actor | null, eventId: string, f: { distance?: string | null; gender?: string | null; ageGroup?: string | null } = {}): Promise<LeaderRow[]> {
  const e = await getEvent(eventId);
  if (!e || !(await canSeeEvent(actor, e))) return [];
  const results = await list<RaceResult>(col(C.results).where("event_id", "==", eventId).where("status", "==", "verified"));
  const regs = new Map((await Promise.all(results.map((r) => getDoc<Registration>(C.registrations, r.registration_id)))).filter(Boolean).map((r) => [r!.id, r!]));
  const profiles = await profileMap(results.map((r) => r.user_id));
  const rows = results.flatMap((rr) => {
    const reg = regs.get(rr.registration_id);
    const p = profiles.get(rr.user_id);
    const d = e.distances.find((x) => x.id === rr.distance_id);
    if (!reg || reg.status !== "registered" || !p || !d) return [];
    if (e.competition_type === "race" && !rr.completed) return [];
    const ag = ageGroup(p.birth_date, e.start_at);
    if (f.distance && rr.distance_id !== f.distance) return [];
    if (f.gender && p.gender !== f.gender) return [];
    if (f.ageGroup && ag !== f.ageGroup) return [];
    return [{
      rank: 0, user_id: rr.user_id,
      display_name: p.show_on_leaderboard ? p.display_name : "นักวิ่งไม่ระบุชื่อ",
      avatar_url: p.show_on_leaderboard ? p.avatar_url : null,
      gender: p.gender, age_group: ag, distance_id: d.id, distance_label: d.label,
      distance_m: rr.distance_m, elapsed_seconds: rr.elapsed_seconds, avg_pace_s: rr.avg_pace_s, status: rr.status,
    }];
  });
  rows.sort((a, b) => e.competition_type === "distance"
    ? b.distance_m - a.distance_m || (a.elapsed_seconds ?? 0) - (b.elapsed_seconds ?? 0)
    : (a.elapsed_seconds ?? 0) - (b.elapsed_seconds ?? 0));
  return rows.slice(0, 1000).map((r, i) => ({ ...r, rank: i + 1 }));
}

export async function eventResults(eventId: string) {
  return list<RaceResult>(col(C.results).where("event_id", "==", eventId));
}

export async function myResults(uid: string) {
  return list<RaceResult>(col(C.results).where("user_id", "==", uid));
}

// ---------- photos ----------
export async function sessionPhotos(sessionId: string) {
  const rows = await list<RunPhoto>(col(C.photos).where("session_id", "==", sessionId));
  return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
}
export async function addPhoto(actor: Actor, sessionId: string, path: string, url: string) {
  const s = await getSession(sessionId);
  if (!s || s.user_id !== actor.id) fail("FORBIDDEN");
  const n = (await sessionPhotos(sessionId)).length;
  if (n >= 4) fail("TOO_MANY_PHOTOS");
  const id = newId();
  await ref(C.photos, id).set({ session_id: sessionId, user_id: actor.id, path, url, created_at: nowIso() } satisfies RunPhoto);
  return id;
}
export async function deletePhoto(actor: Actor, id: string) {
  const p = await getDoc<RunPhoto>(C.photos, id);
  if (!p || p.user_id !== actor.id) fail("FORBIDDEN");
  await ref(C.photos, id).delete();
  return p!;
}

// ---------- groups (session side) ----------
export async function groupSummary(groupId: string) {
  const members = await list<GroupMember>(col(C.groupMembers).where("group_id", "==", groupId));
  const profiles = await profileMap(members.map((m) => m.user_id));
  const sessions = (await list<RunSession>(col(C.sessions).where("group_id", "==", groupId))).filter((s) => s.status === "finished");
  return members.map((m) => {
    const best = sessions.filter((s) => s.user_id === m.user_id).sort((a, b) => b.distance_m - a.distance_m)[0];
    const p = profiles.get(m.user_id);
    return {
      user_id: m.user_id, display_name: p?.display_name ?? "นักวิ่ง", avatar_url: p?.avatar_url ?? null,
      session_id: best?.id ?? null, distance_m: best?.distance_m ?? 0, moving_seconds: best?.moving_seconds ?? 0, finished: Boolean(best),
    };
  });
}

// ---------- group photos with tagged runners ----------
// contextId is a group run id, or a crew day / appointment id (then pass who signed up as memberIds).
export async function addGroupPhoto(actor: Actor, groupId: string, img: { url: string; path: string }, rawTags: unknown, opts: { memberIds?: string[]; title?: string; link?: string } = {}) {
  const ids = new Set(opts.memberIds ?? (await list<GroupMember>(col(C.groupMembers).where("group_id", "==", groupId))).map((m) => m.user_id));
  if (!ids.has(actor.id)) fail("FORBIDDEN");
  const tags: PhotoTag[] = [];
  for (const t of Array.isArray(rawTags) ? rawTags.slice(0, 40) : []) {
    const u = String((t as PhotoTag)?.user_id ?? ""), x = Number((t as PhotoTag)?.x), y = Number((t as PhotoTag)?.y);
    // Only group members can be tagged; each person once.
    if (!ids.has(u) || tags.some((z) => z.user_id === u) || !(x >= 0 && x <= 1 && y >= 0 && y <= 1)) continue;
    tags.push({ user_id: u, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
  }
  const id = newId();
  await ref(C.groupPhotos, id).set({ group_id: groupId, url: img.url, path: img.path, tags, tagged: tags.map((t) => t.user_id), by: actor.id, created_at: nowIso() } satisfies GroupPhoto);
  const title = opts.title ?? (await getDoc<{ name: string }>(C.groups, groupId))?.name ?? "วิ่งกลุ่ม";
  const me = await getDoc<{ display_name: string }>(C.profiles, actor.id);
  for (const t of tags) {
    if (t.user_id === actor.id) continue;
    await notify(t.user_id, "system", `${me?.display_name ?? "เพื่อน"} แท็กคุณในรูปกลุ่ม`, `${title} · พร้อมผลวิ่งของคุณบนภาพ`, opts.link ?? `/app/groups/${groupId}#photos`, { group_id: groupId, photo_id: id });
  }
  return { id };
}

export async function listGroupPhotos(groupId: string) {
  return (await list<GroupPhoto>(col(C.groupPhotos).where("group_id", "==", groupId))).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

// The uploader, the group owner, or anyone tagged in it can remove a photo.
export async function deleteGroupPhoto(actor: Actor, photoId: string) {
  const p = await getDoc<GroupPhoto>(C.groupPhotos, photoId);
  if (!p) fail("NOT_FOUND");
  const g = (await getDoc<{ owner_id: string }>(C.groups, p!.group_id)) ?? (await getDoc<{ owner_id: string }>(C.appointments, p!.group_id));
  if (p!.by !== actor.id && g?.owner_id !== actor.id && !p!.tagged.includes(actor.id) && actor.role !== "admin") fail("FORBIDDEN");
  await ref(C.groupPhotos, photoId).delete();
  return p!;
}

export type { EventDoc };

/** Routes of these runs as [lng, lat] lines, as the viewer may see them (privacy trims apply). */
export async function routesFor(actor: Actor, items: { user_id: string; name: string; session_id: string }[]) {
  const out: { user_id: string; name: string; route: [number, number][] }[] = [];
  for (const it of items.slice(0, 12)) {
    const s = await getSession(it.session_id);
    if (!s) continue;
    const line = await sessionRouteFor(actor, s).catch(() => null);
    if (line && line.length > 1) out.push({ user_id: it.user_id, name: it.name, route: line.map((p) => [p.lng, p.lat]) });
  }
  return out;
}
