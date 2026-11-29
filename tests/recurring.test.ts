import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { FakeDb } from "./fake-firestore";
import { setTestDb } from "@/lib/firebase/admin";
import * as dbm from "@/lib/db";
import type { Actor } from "@/lib/db";

setTestDb(new FakeDb());
const owner: Actor = { id: "rec-owner", role: "runner" };
const friend: Actor = { id: "rec-friend", role: "runner" };

describe("recurring appointments", () => {
  it("computes daily, weekly and monthly times in Bangkok time", () => {
    const start = "2026-01-31T23:00:00.000Z"; // 1 Feb 06:00 Bangkok
    expect(dbm.occurrenceTimes(start, "daily", 3)).toEqual(["2026-01-31T23:00:00.000Z", "2026-02-01T23:00:00.000Z", "2026-02-02T23:00:00.000Z"]);
    expect(dbm.occurrenceTimes(start, "weekly", 2)[1]).toBe("2026-02-07T23:00:00.000Z");
    // 31 Jan 06:00 Bangkok monthly → 28 Feb, 31 Mar
    const m = dbm.occurrenceTimes("2026-01-30T23:00:00.000Z", "monthly", 3);
    expect(m).toEqual(["2026-01-30T23:00:00.000Z", "2026-02-27T23:00:00.000Z", "2026-03-30T23:00:00.000Z"]);
    expect(dbm.occurrenceTimes(start, "daily", 999)).toHaveLength(60);
    expect(dbm.occurrenceTimes(start, null, 5)).toEqual([start]);
  });

  it("creates a series with invites, answers carry forward, deletes the rest", async () => {
    await dbm.ensureUser(owner.id, "o@r.th", "O");
    await dbm.ensureUser(friend.id, "f@r.th", "F");
    await dbm.follow(owner, friend.id);
    await dbm.follow(friend, owner.id);
    const start = new Date(Date.now() + 2 * 86400e3).toISOString();
    const r = await dbm.createAppointment(owner, { title: "วิ่งเช้า", start_at: start, target_m: 5000, location: null, visibility: "friends" }, [friend.id], { repeat: "weekly", count: 4 });
    expect(r.ids).toHaveLength(4);
    expect(r.sent).toBe(1);
    const notes = await dbm.listNotifications(friend.id);
    expect(notes.filter((n) => n.type === "invite")).toHaveLength(1); // one invitation for the whole series
    await dbm.respondInvite(friend, r.ids[1], "accepted");
    const mine = await dbm.myAppointments(friend.id, new Date().toISOString(), new Date(Date.now() + 60 * 86400e3).toISOString());
    expect(mine.map((a) => a.my_invite?.status)).toEqual(["invited", "accepted", "accepted", "accepted"]);
    expect(await dbm.deleteAppointment(owner, r.ids[2], "series")).toBe(2);
    const left = await dbm.myAppointments(owner.id, new Date().toISOString(), new Date(Date.now() + 60 * 86400e3).toISOString());
    expect(left).toHaveLength(2);
  });
});

describe("run schedules", () => {
  it("picks dates by weekday / day of month / date within the range", () => {
    const rows = (keys: (string | number)[]) => keys.map((key) => ({ key, run_type: "easy", target_m: 5000, target_pace: 420 }));
    // 1–14 Dec 2026, Mon (1) + Thu (4)
    const w = dbm.planDates("weekly", "2026-12-01", "2026-12-14", "06:00", rows([1, 4]));
    expect(w.map((x) => x.start_at)).toEqual(["2026-12-02T23:00:00.000Z", "2026-12-06T23:00:00.000Z", "2026-12-09T23:00:00.000Z", "2026-12-13T23:00:00.000Z"]);
    // days 15 and 31 from Jan–Mar: Feb has no 31st
    const m = dbm.planDates("monthly", "2027-01-01", "2027-03-31", "05:30", rows([15, 31]));
    expect(m).toHaveLength(5);
    const d = dbm.planDates("daily", "2026-12-01", "2026-12-07", "18:00", rows(["2026-12-03", "2026-12-05", "2026-12-30"]));
    expect(d.map((x) => x.start_at)).toEqual(["2026-12-03T11:00:00.000Z", "2026-12-05T11:00:00.000Z"]);
    expect(dbm.planDates("daily", "2026-12-05", "2026-12-01", "06:00", rows(["2026-12-03"]))).toEqual([]);
  });

  it("creates the schedule with what to run each day", async () => {
    const from = new Date(Date.now() + 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 15 * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
    const r = await dbm.createPlan(owner, { title: "ซ้อม 10K", location: null, visibility: "friends", kind: "weekly", from, to, time: "06:00", rows: [
      { key: 2, run_type: "tempo", target_m: 6000, target_pace: 345 }, { key: 6, run_type: "long", target_m: 12000, target_pace: 435 },
    ] }, [friend.id]);
    expect(r.ids.length).toBeGreaterThanOrEqual(4);
    const list = await dbm.myAppointments(owner.id, new Date().toISOString(), new Date(Date.now() + 30 * 86400e3).toISOString());
    const mine = list.filter((a) => a.series_id === r.seriesId);
    expect(new Set(mine.map((a) => a.run_type))).toEqual(new Set(["tempo", "long"]));
    expect(mine.find((a) => a.run_type === "long")!.target_pace).toBe(435);
    await expect(dbm.createPlan(owner, { title: "x", location: null, visibility: "friends", kind: "weekly", from, to: from, time: "06:00", rows: [] }, [])).rejects.toThrow("PLAN_EMPTY");
  });
});

describe("sharing a schedule", () => {
  it("lets someone with the link join and leave the remaining days", async () => {
    const stranger: Actor = { id: "rec-stranger", role: "runner" };
    await dbm.ensureUser(stranger.id, "s@r.th", "S");
    const from = new Date(Date.now() + 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 10 * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
    const r = await dbm.createPlan(owner, { title: "แชร์", location: null, visibility: "friends", kind: "daily", from, to, time: "06:00", rows: [{ key: from, run_type: "easy", target_m: 5000, target_pace: 420 }, { key: to, run_type: "long", target_m: 10000, target_pace: 450 }] }, []);
    const p = await dbm.getPlan(r.seriesId);
    expect(p!.items).toHaveLength(2);
    expect((await dbm.joinPlan(stranger, r.seriesId)).added).toBe(2);
    expect((await dbm.getPlan(r.seriesId))!.joined).toBe(1);
    expect((await dbm.listNotifications(owner.id)).some((n) => n.title.includes("เข้าร่วมตาราง"))).toBe(true);
    const cal = await dbm.myAppointments(stranger.id, new Date().toISOString(), new Date(Date.now() + 30 * 86400e3).toISOString());
    expect(cal.filter((a) => a.series_id === r.seriesId)).toHaveLength(2);
    await dbm.leavePlan(stranger, r.seriesId);
    expect((await dbm.getPlan(r.seriesId))!.joined).toBe(0);
    expect(await dbm.getPlan("nope")).toBeNull();
  });
});

describe("open runs (ชวนกันวิ่ง)", () => {
  it("lists public runs once per schedule, with per-day places", async () => {
    const from = new Date(Date.now() + 2 * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 3 * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
    const r = await dbm.createPlan(owner, { title: "ชวนวิ่งสวนลุม", location: "สวนลุม", visibility: "public", kind: "daily", from, to, time: "06:00", rows: [
      { key: from, run_type: "easy", target_m: 5000, target_pace: 420, location: null },
      { key: to, run_type: "long", target_m: 10000, target_pace: 450, location: "สวนรถไฟ" },
    ] }, []);
    const runs = await dbm.listCommunityRuns();
    const mine = runs.filter((x) => x.shareId === r.seriesId);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ days: 2, location: "สวนลุม", going: 1 });
    const p = await dbm.getPlan(r.seriesId);
    expect(p!.items.map((a) => a.location)).toEqual(["สวนลุม", "สวนรถไฟ"]);
    // friends-only plans are not listed
    expect(runs.some((x) => x.title === "แชร์")).toBe(false);
  });
});

describe("editing schedules", () => {
  it("edits one day or the rest, notifies joiners, and blocks others", async () => {
    const joiner: Actor = { id: "rec-joiner", role: "runner" };
    await dbm.ensureUser(joiner.id, "j@r.th", "J");
    const from = new Date(Date.now() + 2 * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 20 * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
    const r = await dbm.createPlan(owner, { title: "แก้ได้", location: "A", visibility: "public", kind: "weekly", from, to, time: "06:00", rows: [0, 1, 2, 3, 4, 5, 6].map((k) => ({ key: k, run_type: "easy", target_m: 5000, target_pace: 420 })) }, []);
    await dbm.joinPlan(joiner, r.seriesId);
    expect(await code(dbm.updateAppointment(joiner, r.ids[0], { title: "x" }))).toBe("FORBIDDEN");
    // one day: new date/time
    const newStart = new Date(Date.now() + 30 * 86400e3).toISOString();
    expect(await dbm.updateAppointment(owner, r.ids[1], { start_at: newStart, location: "B" }, "one")).toBe(1);
    // rest of the schedule from day 3: new time of day + workout
    const n = await dbm.updateAppointment(owner, r.ids[2], { time: "18:30", run_type: "tempo", target_pace: 345 }, "series");
    expect(n).toBe(r.ids.length - 1); // includes day 2, which was moved later
    const p = await dbm.getPlan(r.seriesId);
    const byId = new Map(p!.items.map((a) => [a.id, a]));
    expect(byId.get(r.ids[1])!.location).toBe("B");
    expect(byId.get(r.ids[0])!.run_type).toBe("easy");
    const later = byId.get(r.ids[3])!;
    expect(later.run_type).toBe("tempo");
    expect(new Date(Date.parse(later.start_at) + 7 * 3600e3).toISOString().slice(11, 16)).toBe("18:30");
    expect((await dbm.listNotifications(joiner.id)).some((x) => x.title.includes("แก้ไขตาราง"))).toBe(true);
    await dbm.deleteAppointment(owner, r.ids[0], "series");
    expect((await dbm.listNotifications(joiner.id)).some((x) => x.title.includes("ยกเลิกตาราง"))).toBe(true);
    expect(await dbm.getPlan(r.seriesId)).toBeNull();
  });
});

async function code(p: Promise<unknown>) {
  try { await p; return "OK"; } catch (e) { return (e as Error).message; }
}
