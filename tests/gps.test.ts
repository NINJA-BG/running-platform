import { describe, expect, it } from "vitest";
import { haversine, judgePoint, liveStats, recentPace, signalLevel, type GpsPoint } from "@/lib/gps";

// 0.000108 deg latitude ≈ 12.0 m
const track = (n: number, opts: Partial<GpsPoint> = {}, start = 0): GpsPoint[] =>
  Array.from({ length: n }, (_, i) => ({ seq: start + i + 1, t: 1_700_000_000_000 + (start + i) * 4000, lat: 13.73 + (start + i) * 0.000108, lng: 100.541, acc: 8, seg: 1, ...opts }));

describe("haversine", () => {
  it("measures ~111 km per degree of latitude", () => {
    expect(haversine({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeGreaterThan(111_000);
    expect(haversine({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeLessThan(111_400);
  });
  it("is zero for the same point", () => {
    expect(haversine({ lat: 13.7, lng: 100.5 }, { lat: 13.7, lng: 100.5 })).toBe(0);
  });
});

describe("judgePoint", () => {
  const [a, b] = track(2);
  it("accepts a normal running fix", () => expect(judgePoint(a, b)).toEqual({ ok: true }));
  it("rejects poor accuracy", () => expect(judgePoint(a, { ...b, acc: 45 })).toEqual({ ok: false, reason: "accuracy" }));
  it("rejects teleports faster than 8 m/s", () => expect(judgePoint(a, { ...b, lat: b.lat + 0.01 })).toEqual({ ok: false, reason: "speed" }));
  it("rejects timestamps going backwards", () => expect(judgePoint(b, { ...a, seq: 3 })).toEqual({ ok: false, reason: "time" }));
  it("rejects fixes closer than the sampling interval", () => expect(judgePoint(a, { ...b, t: a.t + 1000 })).toEqual({ ok: false, reason: "too_soon" }));
  it("does not compare across pause segments", () => expect(judgePoint(a, { ...b, seg: 2, lat: b.lat + 0.01 })).toEqual({ ok: true }));
});

describe("liveStats", () => {
  it("sums distance and time and records km splits", () => {
    const s = liveStats(track(100));
    expect(s.distanceM).toBeGreaterThan(1180);
    expect(s.distanceM).toBeLessThan(1195);
    expect(s.movingSeconds).toBe(396);
    expect(s.kmCount).toBe(1);
    expect(s.lastKmSplitSeconds).toBeGreaterThan(320);
    expect(s.lastKmSplitSeconds).toBeLessThan(340);
  });
  it("ignores distance and time across a pause", () => {
    const first = track(10);
    const second = track(10, { seg: 2 }, 50);
    const s = liveStats([...first, ...second]);
    expect(s.movingSeconds).toBe(72);
    expect(s.distanceM).toBeLessThan(230);
  });
});

describe("recentPace", () => {
  it("returns ~5:33 /km for 12 m every 4 s", () => {
    const p = recentPace(track(30))!;
    expect(p).toBeGreaterThan(325);
    expect(p).toBeLessThan(340);
  });
  it("needs some distance first", () => expect(recentPace(track(2))).toBeNull());
});

describe("signalLevel", () => {
  it("is lost without a recent fix", () => expect(signalLevel(null, null, 0)).toBe("lost"));
  it("is lost after 15 s", () => expect(signalLevel(0, 5, 16000)).toBe("lost"));
  it("is weak with poor accuracy", () => expect(signalLevel(1000, 28, 2000)).toBe("weak"));
  it("is good with a fresh accurate fix", () => expect(signalLevel(1000, 5, 2000)).toBe("good"));
});
