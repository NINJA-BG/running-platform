import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { FakeDb } from "./fake-firestore";
import { setTestDb } from "@/lib/firebase/admin";
import * as dbm from "@/lib/db";
import type { Actor } from "@/lib/db";

const fake = new FakeDb();
setTestDb(fake);
const a: Actor = { id: "gp-a", role: "runner" }, b: Actor = { id: "gp-b", role: "runner" }, c: Actor = { id: "gp-c", role: "runner" }, outsider: Actor = { id: "gp-x", role: "runner" };

describe("group photos", () => {
  it("tags only members, notifies them, and lets tagged people remove it", async () => {
    for (const u of [a, b, c, outsider]) await dbm.ensureUser(u.id, `${u.id}@x.th`, u.id);
    await fake.doc("groups/g1").set({ name: "เช้าวันอาทิตย์", owner_id: a.id, start_at: new Date().toISOString(), code: "ABC123" });
    for (const u of [a, b, c]) await fake.doc(`group_members/g1_${u.id}`).set({ group_id: "g1", user_id: u.id, joined_at: new Date().toISOString() });
    const img = { url: "/api/img/x", path: "images/x" };
    expect(await code(dbm.addGroupPhoto(outsider, "g1", img, []))).toBe("FORBIDDEN");
    const { id } = await dbm.addGroupPhoto(a, "g1", img, [
      { user_id: b.id, x: 0.3, y: 0.4 }, { user_id: outsider.id, x: 0.5, y: 0.5 }, { user_id: b.id, x: 0.9, y: 0.9 }, { user_id: c.id, x: 2, y: 0.5 }, { user_id: a.id, x: 0.7, y: 0.4 },
    ]);
    const [p] = await dbm.listGroupPhotos("g1");
    expect(p.tags.map((t) => t.user_id)).toEqual([b.id, a.id]); // outsider, duplicate and off-photo tags dropped
    expect((await dbm.listNotifications(b.id)).some((n) => n.title.includes("แท็กคุณ"))).toBe(true);
    expect((await dbm.listNotifications(a.id)).some((n) => n.title.includes("แท็กคุณ"))).toBe(false);
    expect(await code(dbm.deleteGroupPhoto(c, id))).toBe("FORBIDDEN");
    await dbm.deleteGroupPhoto(b, id);
    expect(await dbm.listGroupPhotos("g1")).toHaveLength(0);
  });
});

async function code(p: Promise<unknown>) {
  try { await p; return "OK"; } catch (e) { return (e as Error).message; }
}
