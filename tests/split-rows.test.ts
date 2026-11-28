import { describe, expect, it } from "vitest";
import { elevGain, parseBatch, splitRows, type LinePoint } from "@/lib/run-engine";

// Straight line north, 1 point every 10 m at a steady pace (secPerKm), optional climb and HR.
function line(totalM: number, secPerKm: number, climbPerKm = 0, hr = 0): LinePoint[] {
  const out: LinePoint[] = [];
  const dLat = 10 / 111195; // ~10 m
  for (let i = 0; i * 10 <= totalM; i++) {
    const m = i * 10;
    out.push({ lat: 13.7 + i * dLat, lng: 100.5, t: (m / 1000) * secPerKm * 1000, g: 1, e: 5 + (m / 1000) * climbPerKm, ...(hr ? { h: hr } : {}) });
  }
  return out;
}

describe("splitRows", () => {
  it("one row per km plus the final partial km", () => {
    const rows = splitRows(line(3100, 250, 4, 160));
    expect(rows.map((r) => r.km)).toEqual([1, 1, 1, 0.1]);
    for (const r of rows.slice(0, 3)) {
      expect(Math.abs(r.pace - 250)).toBeLessThanOrEqual(2);
      expect(r.elev).toBe(4);
      expect(r.hr).toBe(160);
    }
    expect(Math.abs(rows[3].pace - 250)).toBeLessThanOrEqual(5);
  });
  it("works without altitude or heart rate", () => {
    const rows = splitRows(line(2000, 300).map((p) => ({ ...p, e: undefined })));
    expect(rows.length).toBe(2);
    expect(rows[0]).toMatchObject({ elev: null, hr: null });
  });
  it("counts climb, not jitter", () => {
    const g = elevGain(line(3000, 300, 10))!;
    expect(g).toBeGreaterThanOrEqual(27);
    expect(g).toBeLessThanOrEqual(30);
    const flat = line(2000, 300).map((p, i) => ({ ...p, e: 5 + (i % 2) }));
    expect(elevGain(flat)).toBe(0);
  });
  it("drops impossible sensor values", () => {
    const [p] = parseBatch([{ seq: 1, t: 1, lat: 1, lng: 1, acc: 5, seg: 1, alt: 99999, hr: 400 }])!;
    expect(p.alt).toBeNull();
    expect(p.hr).toBeNull();
  });
});
