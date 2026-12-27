import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { FakeDb } from "./fake-firestore";
import { setTestDb } from "@/lib/firebase/admin";
import * as dbm from "@/lib/db";
import type { Actor } from "@/lib/db";

const fake = new FakeDb();
setTestDb(fake);
const boss: Actor = { id: "cr-boss", role: "runner" }, a: Actor = { id: "cr-a", role: "runner" }, b: Actor = { id: "cr-b", role: "runner" }, out: Actor = { id: "cr-out", role: "runner" };

describe("crews", () => {
  it("open crew: join instantly; approval crew: wait for the owner", async () => {
    for (const u of [boss, a, b, out]) await dbm.ensureUser(u.id, `${u.id}@x.th`, u.id);
    const open = await dbm.createCrew(boss, { name: "แก๊งเช้า", join_mode: "open" });
    expect((await dbm.joinCrew(a, open.id)).status).toBe("active");
    expect((await dbm.getCrew(open.id))!.members).toBe(2);
    expect((await dbm.crewByCode(open.code))!.id).toBe(open.id);

    const closed = await dbm.createCrew(boss, { name: "แก๊งปิด", join_mode: "approval" });
    expect((await dbm.joinCrew(b, closed.id)).status).toBe("pending");
    expect(await code(dbm.decideMember(a, closed.id, b.id, true))).toBe("FORBIDDEN");
    await dbm.decideMember(boss, closed.id, b.id, true);
    expect((await dbm.crewMembership(closed.id, b.id))!.status).toBe("active");
    expect((await dbm.listNotifications(b.id)).some((n) => n.title.includes("เข้าแก๊ง"))).toBe(true);
    expect(await code(dbm.removeMember(boss, closed.id, boss.id))).toBe("CREW_OWNER_LEAVE");

    // Private: not listed, invite link only.
    const secret = await dbm.createCrew(boss, { name: "แก๊งลับ", join_mode: "open", visibility: "private" });
    expect((await dbm.discoverCrews()).some((c) => c.id === secret.id)).toBe(false);
    expect((await dbm.discoverCrews()).some((c) => c.id === open.id)).toBe(true);
    expect(await code(dbm.joinCrew(out, secret.id))).toBe("CREW_INVITE_ONLY");
    expect(await code(dbm.joinCrew(out, secret.id, { code: "WRONG1" }))).toBe("CREW_INVITE_ONLY");
    expect((await dbm.joinCrew(out, secret.id, { code: secret.code.toLowerCase() })).status).toBe("active");
    await dbm.updateCrew(boss, secret.id, { visibility: "public" });
    expect((await dbm.getCrew(secret.id))!.visibility).toBe("public");
  });

  it("posts a schedule, members join days, results come from their runs", async () => {
    const crew = await dbm.createCrew(boss, { name: "แก๊งซ้อม", join_mode: "open" });
    await dbm.joinCrew(a, crew.id);
    const from = new Date(Date.now() + 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
    expect(await code(dbm.createPlan(a, { title: "x", location: null, visibility: "crew", kind: "daily", from, to: from, time: "06:00", rows: [{ key: from, run_type: "easy", target_m: 5000, target_pace: 420 }], crew_id: crew.id }, []))).toBe("FORBIDDEN");
    const r = await dbm.createPlan(boss, { title: "วิ่งเช้า", location: "สวน", visibility: "crew", kind: "daily", from, to: from, time: "06:00", rows: [{ key: from, run_type: "easy", target_m: 5000, target_pace: 420 }], crew_id: crew.id }, []);
    const [day] = await dbm.crewDays(crew.id, new Date().toISOString(), new Date(Date.now() + 5 * 86400e3).toISOString());
    expect(day.id).toBe(r.ids[0]);
    expect((await dbm.listNotifications(a.id)).some((n) => n.title.includes("ลงตารางวิ่งใหม่"))).toBe(true);
    expect(await code(dbm.toggleDay(out, day.id, true))).toBe("CREW_MEMBERS_ONLY");
    await dbm.toggleDay(a, day.id, true);
    expect((await dbm.daySignups([day.id])).get(day.id)).toEqual([a.id]);
    // someone outside joins via the share link → auto-joins the open crew
    await dbm.joinPlan(out, r.seriesId);
    expect((await dbm.crewMembership(crew.id, out.id))!.status).toBe("active");
    // a's run that morning counts for the day
    await fake.doc("sessions/s-a").set({ user_id: a.id, status: "finished", started_at: new Date(Date.parse(day.start_at) + 10 * 60e3).toISOString(), distance_m: 5200, moving_seconds: 2100, path: null, sport: "run" });
    await fake.doc("sessions/s-a-late").set({ user_id: a.id, status: "finished", started_at: new Date(Date.parse(day.start_at) + 20 * 3600e3).toISOString(), distance_m: 9000, moving_seconds: 3000, path: null, sport: "run" });
    const res = await dbm.dayResults(day.id);
    const row = res!.rows.find((x) => x.user_id === a.id)!;
    expect(row.session!.id).toBe("s-a");
    expect(res!.rows.find((x) => x.user_id === out.id)!.session).toBeNull();
    // leaving the crew drops your sign-ups
    await dbm.removeMember(a, crew.id, a.id);
    expect((await dbm.daySignups([day.id])).get(day.id)).toEqual([out.id]);
    expect(await code(dbm.deleteCrew(a, crew.id))).toBe("FORBIDDEN");
    await dbm.deleteCrew(boss, crew.id);
    expect(await dbm.getCrew(crew.id)).toBeNull();
  });
});

async function code(p: Promise<unknown>) {
  try { await p; return "OK"; } catch (e) { return (e as Error).message; }
}
