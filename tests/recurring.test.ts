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
