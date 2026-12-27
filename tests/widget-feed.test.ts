import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { FakeDb } from "./fake-firestore";
import { setTestDb } from "@/lib/firebase/admin";
import * as dbm from "@/lib/db";

const fake = new FakeDb();
setTestDb(fake);

describe("widget feed", () => {
  it("is off until the runner turns it on, then sums this week", async () => {
    await dbm.ensureUser("w1", "w1@x.th", "นักวิ่ง");
    await dbm.updateProfile("w1", { username: "wingtest" });
    const now = Date.parse("2026-12-23T05:00:00Z"); // Wed 12:00 Bangkok
    expect(await dbm.widgetFeed("wingtest", now)).toBeNull();
    await dbm.updateProfile("w1", { widget_public: true });
    await fake.doc("sessions/a").set({ user_id: "w1", status: "finished", started_at: "2026-12-21T23:30:00Z", distance_m: 5000, moving_seconds: 1800 }); // Tue 06:30
    await fake.doc("sessions/b").set({ user_id: "w1", status: "finished", started_at: "2026-12-20T23:30:00Z", distance_m: 3000, moving_seconds: 1100 }); // Mon 06:30
    await fake.doc("sessions/c").set({ user_id: "w1", status: "finished", started_at: "2026-12-20T15:00:00Z", distance_m: 8000, moving_seconds: 2900 }); // Sun 22:00, last week
    const f = (await dbm.widgetFeed("wingtest", now))!;
    expect(f.week.map((d) => d.date)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(f.week[0].m).toBe(3000);
    expect(f.week[1].m).toBe(5000);
    expect(f.weekM).toBe(8000);
    expect(f.weekRuns).toBe(2);
    expect(f.avgWeekM).toBe(2000);
    expect(f.last!.m).toBe(5000);
    expect(f.upcoming).toEqual([]);
    expect(f.races).toEqual([]);
    expect(f.racesNew).toBe(0);
    expect(JSON.stringify(f)).not.toMatch(/path|location|hr/);
  });
});
