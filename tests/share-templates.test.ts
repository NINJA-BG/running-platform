import { describe, expect, it } from "vitest";
import { availableTemplates, type ShareRun } from "@/lib/share-templates";

const base: ShareRun = { title: "x", startedAt: "2026-12-05T23:08:00Z", distanceM: 5000, seconds: 1800, route: [], splits: [], elevGain: null, elevMax: null, place: null };
describe("share templates", () => {
  it("only offers templates whose data exists", () => {
    const ids = availableTemplates(base).map((t) => t.id);
    expect(ids).toEqual(["stack", "row", "start", "card"]);
    const all = availableTemplates({ ...base, route: [[100, 13], [100.01, 13.01]], splits: [{ km: 1, pace: 400 }], elevGain: 20, place: "สวนลุม" }).map((t) => t.id);
    expect(all).toHaveLength(14);
    expect(all[0]).toBe("map");
  });
});

import { initialOf } from "@/lib/share-templates";
describe("initialOf", () => {
  it("skips Thai leading vowels", () => {
    expect(initialOf("แก๊งวิ่งเช้า")).toBe("ก");
    expect(initialOf("โคราชรันเนอร์")).toBe("ค");
    expect(initialOf("Wing")).toBe("W");
  });
});
