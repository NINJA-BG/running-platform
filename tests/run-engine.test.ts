import { describe, expect, it } from "vitest";
import { ageGroup, finishFlags, ingest, lineLength, parseBatch, simplify, timedStatus, trimEnds } from "@/lib/run-engine";

const state = (startedAtMs: number) => ({ startedAtMs, lastSeq: 0, lastValid: null, distanceM: 0, movingSeconds: 0, maxGapSeconds: 0, validPoints: 0, totalPoints: 0 });

describe("run engine", () => {
  it("rejects bad points and keeps good ones", () => {
    const t0 = 1_700_000_000_000;
    const pts = parseBatch([
      { seq: 1, t: t0, lat: 13.75, lng: 100.5, acc: 5, seg: 1 },
      { seq: 2, t: t0 + 3000, lat: 13.75009, lng: 100.5, acc: 80, seg: 1 }, // accuracy
      { seq: 3, t: t0 + 6000, lat: 13.7501, lng: 100.5, acc: 5, seg: 1 },
      { seq: 4, t: t0 + 7000, lat: 13.76, lng: 100.5, acc: 5, seg: 1 }, // 1 km in 1 s
      { seq: 5, t: t0 + 9e9, lat: 13.7502, lng: 100.5, acc: 5, seg: 1 }, // future
      { seq: "x", t: 0, lat: 0, lng: 0 },
    ])!;
    expect(pts).toHaveLength(5);
    const out = ingest(state(t0), pts, t0 + 60_000);
    expect(out.stored.map((p) => p.r)).toEqual([null, "accuracy", null, "speed", "future"]);
    expect(out.state.distanceM).toBeGreaterThan(10);
    expect(out.state.distanceM).toBeLessThan(12);
    expect(ingest(out.state, pts, t0 + 60_000).accepted).toBe(0);
  });

  it("rejects oversized batches", () => expect(parseBatch(new Array(501).fill({}))).toBeNull());

  it("flags poor runs", () => {
    expect(finishFlags({ totalPoints: 10, validPoints: 7, maxGapSeconds: 200, distanceM: 50 })).toEqual(["low_quality", "gps_gap", "too_short"]);
    expect(finishFlags({ totalPoints: 100, validPoints: 95, maxGapSeconds: 10, distanceM: 5000 })).toEqual([]);
  });

  it("trims 200 m off both ends and simplifies straight lines", () => {
    const line = Array.from({ length: 101 }, (_, i) => ({ lat: 13.75 + (i * 10) / 111195, lng: 100.5 }));
    expect(simplify(line)).toHaveLength(2);
    const t = trimEnds(line, 200)!;
    expect(lineLength(line) - lineLength(t)).toBeCloseTo(400, 0);
    expect(trimEnds(line.slice(0, 50), 200)).toBeNull();
  });

  it("derives status from time", () => {
    const e = { status: "published", start_at: "2026-01-10T00:00:00Z", end_at: "2026-01-20T00:00:00Z", reg_end_at: "2026-01-05T00:00:00Z" };
    expect(timedStatus(e, Date.parse("2026-01-01"))).toBe("published");
    expect(timedStatus(e, Date.parse("2026-01-06"))).toBe("registration_closed");
    expect(timedStatus(e, Date.parse("2026-01-12"))).toBe("ongoing");
    expect(timedStatus(e, Date.parse("2026-01-21"))).toBe("completed");
    expect(timedStatus({ ...e, status: "draft" }, Date.parse("2026-01-21"))).toBe("draft");
  });

  it("age groups", () => {
    expect(ageGroup("1990-06-15", "2026-06-14T00:00:00Z")).toBe("30–39");
    expect(ageGroup("2010-01-01", "2026-06-14T00:00:00Z")).toBe("ต่ำกว่า 18");
    expect(ageGroup(null, "2026-06-14T00:00:00Z")).toBe("ไม่ระบุ");
  });
});
