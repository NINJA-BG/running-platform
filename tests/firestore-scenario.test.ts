import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { FakeDb } from "./fake-firestore";
import { setTestDb } from "@/lib/firebase/admin";
import * as dbm from "@/lib/db";
import type { Actor } from "@/lib/db";

const fake = new FakeDb();
setTestDb(fake);

const admin: Actor = { id: "u-admin", role: "admin" };
const owner: Actor = { id: "u-owner", role: "runner" };
const runA: Actor = { id: "u-a", role: "runner" };
const runB: Actor = { id: "u-b", role: "runner" };

const iso = (ms: number) => new Date(ms).toISOString();
const H = 3600e3;

async function code(p: Promise<unknown>) {
  try { await p; return "OK"; } catch (e) { return (e as Error).message; }
}

// A straight run north at ~3 m/s, one fix every 3 s.
function track(startMs: number, meters: number, opts: { lat0?: number; lng0?: number; seqFrom?: number; seg?: number } = {}) {
  const lat0 = opts.lat0 ?? 13.75, lng0 = opts.lng0 ?? 100.5;
  const step = 9; // metres per 3 s
  const pts = [];
  for (let i = 0; i * step <= meters; i++) {
    pts.push({ seq: (opts.seqFrom ?? 1) + i, t: startMs + i * 3000, lat: lat0 + (i * step) / 111195, lng: lng0, acc: 8, seg: opts.seg ?? 1 });
  }
  return pts;
}

async function backdate(sessionId: string, ms: number) {
  await fake.doc(`sessions/${sessionId}`).update({ started_at: iso(ms) });
}

let orgId = "", eventId = "", distId = "", regA = "";

describe("Firestore data layer scenario", () => {
  beforeAll(async () => {
    for (const [u, email, name] of [[admin, "admin@x.th", "Admin"], [owner, "owner@x.th", "Org Owner"], [runA, "a@x.th", "Runner A"], [runB, "b@x.th", "Runner B"]] as const) {
      await dbm.ensureUser(u.id, email, name);
    }
    await fake.doc("users/u-admin").update({ role: "admin" });
  });

  it("creates user documents once, with defaults", async () => {
    await dbm.ensureUser(runA.id, "A@X.TH", "ignored");
    const p = await dbm.getProfile(runA.id);
    expect(p?.display_name).toBe("Runner A");
    expect(p?.trim_route).toBe(true);
    expect((await dbm.getUserDoc(runA.id))?.email).toBe("a@x.th");
  });

  it("usernames are unique", async () => {
    await dbm.updateProfile(runA.id, { username: "runner_a" });
    expect(await code(dbm.updateProfile(runB.id, { username: "runner_a" }))).toBe("USERNAME_TAKEN");
    expect((await dbm.profileByUsername("runner_a"))?.id).toBe(runA.id);
  });

  it("organizer flow and event approval", async () => {
    orgId = await dbm.applyOrganizer(owner, { name: "Bangkok Runners", slug: "bkk-run", description: "", contact_email: "" });
    expect(await code(dbm.applyOrganizer(runB, { name: "x", slug: "bkk-run", description: "", contact_email: "" }))).toBe("SLUG_TAKEN");
    const now = Date.now();
    eventId = await dbm.createEvent(owner, orgId, {
      name: "Virtual 5K", code: "V5K", description: null, rules: null, category_id: null, event_type: "virtual", competition_type: "distance",
      start_at: iso(now - 2 * H), end_at: iso(now + 48 * H), reg_start_at: iso(now - 24 * H), reg_end_at: iso(now + 24 * H),
      location_name: null, location: null, max_participants: null,
    }, [5]);
    expect(await code(dbm.createEvent(runB, orgId, {} as never, []))).toBe("FORBIDDEN");
    expect(await code(dbm.setEventStatus(owner, eventId, "pending_approval", null))).toBe("ORGANIZER_NOT_APPROVED");
    await dbm.reviewOrganizer(admin, orgId, "approved", null);
    expect(await code(dbm.setEventStatus(owner, eventId, "published", null))).toBe("INVALID_TRANSITION");
    await dbm.setEventStatus(owner, eventId, "pending_approval", null);
    expect(await code(dbm.setEventStatus(admin, eventId, "draft", ""))).toBe("REASON_REQUIRED");
    await dbm.setEventStatus(admin, eventId, "published", null);
    const e = await dbm.getEvent(eventId);
    distId = e!.distances[0].id;
    expect(e!.distances[0].distance_m).toBe(5000);
    expect(await code(dbm.setEventStatus(runB, eventId, "completed", null))).toBe("FORBIDDEN");
    const n = await dbm.listNotifications(owner.id);
    expect(n.some((x) => x.title.includes("อนุมัติกิจกรรมแล้ว"))).toBe(true);
  });

  it("registration rules", async () => {
    expect(await code(dbm.registerForEvent(runA, eventId, distId, "", false))).toBe("CONSENT_REQUIRED");
    const r = await dbm.registerForEvent(runA, eventId, distId, "A", true);
    regA = r.id;
    expect(r.reg_no).toBe("V5K-00001");
    expect(await code(dbm.registerForEvent(runA, eventId, distId, "", true))).toBe("ALREADY_REGISTERED");
    expect(await code(dbm.registerForEvent(runA, eventId, "nope", "", true))).toBe("DISTANCE_NOT_FOUND");
    expect((await dbm.getEvent(eventId))!.reg_count).toBe(1);
    expect(await code(dbm.removeDistance(owner, eventId, distId))).toBe("DISTANCE_IN_USE");
  });

  it("GPS is validated on the server and the result is computed", async () => {
    const sid = await dbm.startSession(runA, { registrationId: regA, groupId: null, client: "test" });
    expect(await dbm.startSession(runA, { registrationId: regA, groupId: null, client: "test" })).toBe(sid);
    const t0 = Date.now() - 40 * 60e3;
    await backdate(sid, t0);
    const pts = track(t0, 5200);
    // noise: bad accuracy, a teleport, a duplicate
    pts.splice(10, 0, { ...pts[10], seq: 9999, acc: 120 });
    const all = pts.filter((p) => p.seq !== 9999);
    all[50] = { ...all[50], lat: all[50].lat + 0.01 }; // 1.1 km jump in 3 s
    const first = await dbm.ingestBatch(runA, sid, all.slice(0, 300));
    expect(first.accepted).toBe(300);
    const again = await dbm.ingestBatch(runA, sid, all.slice(250, 300));
    expect(again.accepted).toBe(0); // duplicates ignored
    await dbm.ingestBatch(runA, sid, all.slice(300));
    await dbm.ingestBatch(runA, sid, [{ seq: 100000, t: Date.now(), lat: 13.8, lng: 100.5, acc: 99, seg: 1 }]);
    expect(await code(dbm.ingestBatch(runB, sid, []))).toBe("SESSION_NOT_FOUND");
    expect(await code(dbm.ingestBatch(runA, sid, "x"))).toBe("BAD_BATCH");

    const res = await dbm.finishSession(runA, sid);
    const s = await dbm.getSession(sid);
    expect(s!.status).toBe("finished");
    expect(s!.distance_m).toBeGreaterThan(5150);
    expect(s!.distance_m).toBeLessThan(5250);
    expect(s!.total_points - s!.valid_points).toBe(2);
    expect(res.flags).toEqual([]);
    expect(s!.splits.length).toBe(5);
    expect(s!.splits[0]).toBeGreaterThan(300);
    expect(s!.path!.length).toBeLessThan(10); // straight line simplifies
    expect(await code(dbm.ingestBatch(runA, sid, []))).toBe("SESSION_CLOSED");

    const result = await fake.doc(`results/${regA}`).get();
    expect(result.data()).toMatchObject({ completed: true, status: "verified" });
    const lb = await dbm.leaderboard(null, eventId);
    expect(lb).toHaveLength(1);
    expect(lb[0]).toMatchObject({ rank: 1, display_name: "Runner A", user_id: runA.id });
    expect((await dbm.listNotifications(runA.id)).some((n) => n.type === "goal")).toBe(true);
    const ach = await dbm.userAchievements(runA.id);
    expect(ach.find((a) => a.code === "first_run")?.earned_at).toBeTruthy();
    expect(await code(dbm.cancelRegistration(runA, regA))).toBe("ALREADY_RAN");

    const stats = await dbm.runnerStats(runA.id);
    expect(stats.sessions).toBe(1);
    expect(stats.week_distance_m).toBeGreaterThan(5000);
  });

  it("privacy: others see a trimmed route, hidden name on leaderboard", async () => {
    const [s] = await dbm.mySessions(runA.id);
    const own = await dbm.sessionRouteFor(runA, s);
    const other = await dbm.sessionRouteFor(runB, s);
    const { lineLength } = await import("@/lib/run-engine");
    expect(lineLength(own!) - lineLength(other!)).toBeGreaterThan(390);
    await dbm.updateProfile(runA.id, { show_on_leaderboard: false });
    expect((await dbm.leaderboard(null, eventId))[0].display_name).toBe("นักวิ่งไม่ระบุชื่อ");
    await dbm.updateProfile(runA.id, { is_public: false });
    expect(await dbm.canViewSession(runB, s)).toBe(false);
    expect(await dbm.canViewSession(owner, s)).toBe(true); // event staff
    await dbm.updateProfile(runA.id, { is_public: true, show_on_leaderboard: true });
  });

  it("race with a checkpoint: missed checkpoint waits for the organizer", async () => {
    const now = Date.now();
    const raceId = await dbm.createEvent(owner, orgId, {
      name: "City Race", code: "CR10", description: null, rules: null, category_id: null, event_type: "onsite", competition_type: "race",
      start_at: iso(now - 1 * H), end_at: iso(now + 5 * H), reg_start_at: iso(now - 24 * H), reg_end_at: iso(now + 1 * H),
      location_name: "Lumpini", location: { lat: 13.73, lng: 100.54 }, max_participants: 1,
    }, [2]);
    const e = await dbm.getEvent(raceId);
    const d = e!.distances[0].id;
    // A route is optional: an on-site event can be submitted without one.
    await dbm.setEventStatus(owner, raceId, "pending_approval", null);
    expect((await dbm.getEvent(raceId))!.status).toBe("pending_approval");
    expect(await code(dbm.saveRoute(owner, raceId, d, [{ lat: 13.75, lng: 100.5 }], []))).toBe("ROUTE_TOO_SHORT");
    await dbm.saveRoute(owner, raceId, d, [{ lat: 13.75, lng: 100.5 }, { lat: 13.77, lng: 100.5 }], [{ name: "Far", lat: 13.9, lng: 100.9, radius_m: 50 }]);
    await dbm.setEventStatus(owner, raceId, "pending_approval", null);
    await dbm.setEventStatus(admin, raceId, "published", null);
    const r = await dbm.registerForEvent(runA, raceId, d, "", true);
    expect(await code(dbm.registerForEvent(runB, raceId, d, "", true))).toBe("EVENT_FULL");
    const sid = await dbm.startSession(runA, { registrationId: r.id, groupId: null, client: null });
    const t0 = Date.now() - 20 * 60e3;
    await backdate(sid, t0);
    await dbm.ingestBatch(runA, sid, track(t0, 2100));
    const out = await dbm.finishSession(runA, sid);
    expect(out.flags).toContain("missed_checkpoint");
    const rr = (await fake.doc(`results/${r.id}`).get()).data()!;
    expect(rr.status).toBe("pending");
    expect(await dbm.leaderboard(null, raceId)).toHaveLength(0);
    expect(await code(dbm.verifyResult(runB, r.id, "verified", null))).toBe("FORBIDDEN");
    expect(await code(dbm.verifyResult(owner, r.id, "rejected", ""))).toBe("REASON_REQUIRED");
    await dbm.verifyResult(owner, r.id, "verified", null);
    // Not completed (missed checkpoint) so it still is not ranked in a race.
    expect(await dbm.leaderboard(null, raceId)).toHaveLength(0);
    const live = await dbm.eventLiveStatus(raceId);
    expect(live).toMatchObject({ registered: 1, running: 0 });
  });

  it("follows, friends and appointments", async () => {
    await dbm.updateProfile(runB.id, { allow_follow: false });
    expect(await code(dbm.follow(runA, runB.id))).toBe("FOLLOW_NOT_ALLOWED");
    await dbm.updateProfile(runB.id, { allow_follow: true });
    await dbm.follow(runA, runB.id);
    expect(await dbm.isFriend(runA.id, runB.id)).toBe(false);
    const appt1 = await dbm.createAppointment(runA, { title: "Easy run", start_at: iso(Date.now() + 20 * 60e3), target_m: 5000, location: "Park", visibility: "friends" }, [runB.id]);
    expect(appt1).toMatchObject({ sent: 0, failed: 1 }); // not friends yet
    await dbm.follow(runB, runA.id);
    expect(await dbm.isFriend(runA.id, runB.id)).toBe(true);
    const appt = await dbm.createAppointment(runA, { title: "Long run", start_at: iso(Date.now() + 20 * 60e3), target_m: 10000, location: "Park", visibility: "friends" }, [runB.id]);
    expect(appt.sent).toBe(1);
    await dbm.respondInvite(runB, appt.id, "accepted");
    const mine = await dbm.myAppointments(runB.id, iso(Date.now() - H), iso(Date.now() + 24 * H));
    expect(mine.map((a) => a.title)).toContain("Long run");
    const sent = await dbm.sendReminders();
    expect(sent).toBeGreaterThanOrEqual(2);
    expect(await dbm.sendReminders()).toBe(0); // only once per stage
    const bNotes = await dbm.listNotifications(runB.id);
    expect(bNotes.some((n) => n.title.includes("นาที ถึงเวลานัดวิ่ง"))).toBe(true);
    // At the start time the "it's time" reminder goes out, once, linking to the run screen.
    const atStart = Date.now() + 21 * 60e3;
    expect(await dbm.sendReminders(atStart)).toBeGreaterThanOrEqual(2);
    expect(await dbm.sendReminders(atStart + 60e3)).toBe(0);
    const startNote = (await dbm.listNotifications(runB.id)).find((n) => n.title === "ถึงเวลานัดวิ่งแล้ว");
    expect(startNote?.link).toBe("/app/run");
    // Scheduler lease: a second tick within the minute is skipped.
    const t0 = Date.now();
    expect((await dbm.tick(t0)).ran).toBe(true);
    expect((await dbm.tick(t0 + 5e3)).ran).toBe(false);
    expect((await dbm.tick(t0 + 60e3)).ran).toBe(true);
    // Only admins set reminder timing.
    expect(await code(dbm.saveReminderConfig(runA, { advance_hours: 12 }))).toBe("FORBIDDEN");
    expect(await code(dbm.deleteAppointment(runB, appt.id))).toBe("FORBIDDEN");
    const sugg = await dbm.suggestPeople(owner.id);
    expect(Array.isArray(sugg)).toBe(true);
  });

  it("group runs: create, join by code, summary", async () => {
    const g = await dbm.createGroup(runA, { name: "Sunday crew", start_at: iso(Date.now() + 2 * H), mode: "anywhere", target_m: 3000, meeting_point: null });
    expect(g!.code).toMatch(/^[A-Z0-9]{4}$/);
    expect(await code(dbm.joinGroup(runB, "ZZZZ0"))).toBe("GROUP_NOT_FOUND");
    expect(await dbm.joinGroup(runB, g!.code.toLowerCase())).toBe(g!.id);
    expect(await code(dbm.startSession(owner, { registrationId: null, groupId: g!.id, client: null }))).toBe("NOT_GROUP_MEMBER");
    const sid = await dbm.startSession(runB, { registrationId: null, groupId: g!.id, client: null });
    const t0 = Date.now() - 15 * 60e3;
    await backdate(sid, t0);
    await dbm.ingestBatch(runB, sid, track(t0, 1500));
    await dbm.setPaused(runB, sid, true);
    await dbm.setPaused(runB, sid, false);
    // second segment after a pause: the gap is not counted as distance
    await dbm.ingestBatch(runB, sid, track(t0 + 600e3, 900, { lat0: 13.9, seqFrom: 1000, seg: 2 }));
    await dbm.finishSession(runB, sid);
    const sum = await dbm.groupSummary(g!.id);
    const b = sum.find((x) => x.user_id === runB.id)!;
    expect(b.finished).toBe(true);
    expect(b.distance_m).toBeGreaterThan(2350);
    expect(b.distance_m).toBeLessThan(2450);
    expect(sum.find((x) => x.user_id === runA.id)!.finished).toBe(false);
    expect((await dbm.listNotifications(runA.id)).some((n) => n.title.includes("เข้าร่วมกลุ่ม"))).toBe(true);
  });

  it("admin and dashboards", async () => {
    expect(await code(dbm.adminUpdateUser(owner, runB.id, { status: "suspended" }))).toBe("FORBIDDEN");
    expect(await code(dbm.adminUpdateUser(admin, admin.id, { role: "runner" }))).toBe("CANNOT_CHANGE_OWN_ROLE");
    await dbm.adminUpdateUser(admin, runB.id, { status: "suspended" });
    expect((await dbm.getUserDoc(runB.id))!.status).toBe("suspended");
    const st = await dbm.adminStats();
    expect(st).toMatchObject({ users: 4, organizers: 1, events: 2 });
    const os = await dbm.organizerStats(orgId);
    expect(os.registrations).toBe(2);
    expect(os.finishers).toBe(1);
    const unread = await dbm.unreadCount(runA.id);
    expect(unread).toBeGreaterThan(0);
    await dbm.markAllRead(runA.id);
    expect(await dbm.unreadCount(runA.id)).toBe(0);
    const exp = await dbm.exportUserData(runA.id);
    expect(exp.sessions.length).toBeGreaterThan(0);
    expect((await dbm.auditLog()).length).toBeGreaterThan(3);
  });

  it("time-based status refresh", async () => {
    await fake.doc(`events/${eventId}`).update({ end_at: iso(Date.now() - 1000) });
    expect(await dbm.refreshEventStatuses()).toBeGreaterThanOrEqual(1);
    expect((await dbm.getEvent(eventId))!.status).toBe("completed");
  });

  it("imports a watch file once, with splits", async () => {
    const t0 = Date.now() - 3 * H;
    const pts = Array.from({ length: 301 }, (_, i) => ({ t: t0 + i * 3000, lat: 13.7 + (i * 10) / 111195, lng: 100.5, alt: 5 + i * 0.02, hr: 150 }));
    const { id } = (await dbm.importRun(runA, { points: pts, sport: "run" }))!;
    const s = await dbm.getSession(id);
    expect(s!.status).toBe("finished");
    expect(Math.round(s!.distance_m / 100)).toBe(30);
    expect(s!.split_rows!.length).toBe(3);
    expect(s!.avg_hr).toBe(150);
    expect(await code(dbm.importRun(runA, { points: pts, sport: "run" }))).toBe("ALREADY_IMPORTED");
    expect(await code(dbm.importRun(runA, { points: [pts[0]] }))).toBe("BAD_FILE");
  });
});
