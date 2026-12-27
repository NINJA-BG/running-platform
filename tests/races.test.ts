import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { FakeDb } from "./fake-firestore";
import { setTestDb } from "@/lib/firebase/admin";
import * as dbm from "@/lib/db";

const fake = new FakeDb();
setTestDb(fake);

const raw = (id: number, start: string, extra: Record<string, unknown> = {}) => ({
  id, title: `งานวิ่ง ${id}`, url: `https://patrunning.com/events/r${id}/`, start_date: start, end_date: start,
  venue: "สวนลุมพินี", province: { id: 1, slug: "bangkok", name: "กรุงเทพมหานคร" }, types: [{ slug: "event-run" }],
  is_free: false, is_trail: false, register_url: "https://reg.example.com/x", distances: "5K / 10K", contact: "0812345678",
  organizer: "ผู้จัด", image: "https://patrunning.com/wp-content/uploads/a.webp", modified: `2026-12-2${id % 10}T00:00:00+00:00`,
  registration: { status: "open", close_date: "2027-01-01" }, distances_km: [5, 10], ...extra,
});

describe("PATRUNNING races", () => {
  it("maps fields, drops phone numbers and bad links", () => {
    const r = dbm.toRace(raw(1, "2027-01-10", { register_url: "javascript:alert(1)" }), "2026-12-27T00:00:00Z")!;
    expect(r.title).toBe("งานวิ่ง 1");
    expect(r.province).toBe("กรุงเทพมหานคร");
    expect(r.register_url).toBeNull();
    expect(JSON.stringify(r)).not.toContain("0812345678");
    expect(dbm.toRace({ id: 2, title: "x" }, "now")).toBeNull();
  });

  it("syncs pages, then only changes; notifies opted-in runners of later additions", async () => {
    await dbm.ensureUser("rf", "rf@x.th", "fan");
    await dbm.ensureUser("off", "off@x.th", "quiet");
    await fake.doc("prefs/off").set({ race_new: false }, { merge: true });
    const calls: string[] = [];
    const page = (rows: unknown[]) => ({ ok: true, status: 200, json: async () => rows });
    const first = vi.fn(async (url: string) => { calls.push(url); return /[?&]page=1(&|$)/.test(url) ? page(Array.from({ length: 100 }, (_, i) => raw(100 + i, "2027-02-01"))) : page([raw(300, "2027-03-05", { is_trail: true, distances_km: [21] })]); });
    const now = Date.parse("2026-12-27T03:00:00Z");
    const a = await dbm.syncRaces(now, { fetcher: first as unknown as typeof fetch });
    expect(a).toMatchObject({ ran: true, added: 101 });
    expect(calls[0]).not.toContain("modified_since");
    expect((await dbm.listNotifications("rf")).length).toBe(0); // first import is not news
    expect((await dbm.syncRaces(now + 3600e3, { fetcher: first as unknown as typeof fetch })).ran).toBe(false);

    const later = vi.fn(async (_url: string) => page([raw(400, "2027-01-20"), raw(100, "2027-02-01", { title: "เปลี่ยนชื่อ" })]));
    const b = await dbm.syncRaces(now + 7 * 3600e3, { fetcher: later as unknown as typeof fetch });
    expect(b).toMatchObject({ added: 1, updated: 1 });
    expect(String(later.mock.calls[0][0])).toContain("modified_since=");
    const n = (await dbm.listNotifications("rf"))[0];
    expect(n.title).toBe("งานวิ่งใหม่: งานวิ่ง 400");
    expect(n.body).toBe("20 ม.ค. · กรุงเทพมหานคร");
    expect(n.link).toBe("/races?new=1");
    expect((await dbm.listNotifications("off")).length).toBe(0); // turned it off
    expect((await dbm.getRace("patrunning-400"))!.added_at).toBeTruthy();
    expect((await dbm.getRace("patrunning-101"))!.added_at).toBeUndefined(); // first import is not "new"
    expect((await dbm.listRaces({ fresh: true }, now + 7 * 3600e3)).races.map((r) => r.source_id)).toEqual([400]);
    expect((await dbm.homeRaces(null, now + 7 * 3600e3, 3)).races[0].source_id).toBe(400);
    expect((await dbm.getRace("patrunning-100"))!.title).toBe("เปลี่ยนชื่อ");

    const all = await dbm.listRaces({}, now);
    expect(all.total).toBe(102);
    expect(all.races[0].source_id).toBe(400);
    expect((await dbm.listRaces({ distance: "trail" }, now)).races.map((r) => r.source_id)).toEqual([300]);
    expect((await dbm.listRaces({ distance: "half" }, now)).total).toBe(1);
    expect((await dbm.listRaces({ month: "2027-01" }, now)).total).toBe(1);
    expect(all.provinces).toEqual([["bangkok", "กรุงเทพมหานคร"]]);
    const home = await dbm.homeRaces("กรุงเทพ", now, 3);
    expect(home.province).toBe("กรุงเทพมหานคร");
    expect(home.races).toHaveLength(3);
    expect((await dbm.homeRaces("ภูเก็ต", now, 3)).province).toBeNull();
  });
});

import { isRaceClosed, toRace } from "@/lib/db/races";
describe("closed and fees", () => {
  const now = Date.parse("2026-12-28T05:00:00Z");
  it("hides races whose registration closed or whose close date passed", () => {
    expect(isRaceClosed({ reg_status: "closed", reg_close: null }, now)).toBe(true);
    expect(isRaceClosed({ reg_status: "open", reg_close: "2026-12-27" }, now)).toBe(true);
    expect(isRaceClosed({ reg_status: "open", reg_close: "2026-12-28" }, now)).toBe(false);
    expect(isRaceClosed({ reg_status: null, reg_close: null }, now)).toBe(false);
  });
  it("keeps the lowest listed fee", () => {
    const r = toRace({ id: 1, title: "A", start_date: "2027-01-10", prices: [{ name: "10K", price: 650, early: 590 }, { name: "5K", price: "450 บาท" }, { name: "วิ่งฟรี", price: null }] }, "x");
    expect(r?.min_price).toBe(450);
    expect(toRace({ id: 2, title: "B", start_date: "2027-01-10", prices: [] }, "x")?.min_price).toBeNull();
  });
});
