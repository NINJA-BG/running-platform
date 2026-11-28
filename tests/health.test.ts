import { describe, expect, it } from "vitest";
import { analyzeRun } from "@/lib/health";

const base = { distanceM: 10040, movingSeconds: 3024, splits: [312, 305, 300, 308, 298, 310, 306, 302, 295, 288], weightKg: 68, typicalPaceS: 317, weekDistanceM: 42400, prev4WeekAvgM: 31000 };

describe("analyzeRun", () => {
  it("estimates calories at ~1 kcal/kg/km", () => expect(analyzeRun(base).caloriesKcal).toBe(683));
  it("returns no calories without a weight", () => expect(analyzeRun({ ...base, weightKg: null }).caloriesKcal).toBeNull());
  it("detects a negative split and the spread", () => {
    const r = analyzeRun(base);
    expect(r.negativeSplit).toBe(true);
    expect(r.halfDiffS).toBe(-4);
    expect(r.splitSpreadS).toBe(24);
  });
  it("rates faster-than-usual as hard", () => {
    const r = analyzeRun(base);
    expect(r.paceVsTypicalS).toBe(-16);
    expect(r.effort).toBe("hard");
  });
  it("rates slower-than-usual as easy", () => expect(analyzeRun({ ...base, typicalPaceS: 270 }).effort).toBe("easy"));
  it("warns when weekly load jumps over 30%", () => {
    const r = analyzeRun(base);
    expect(r.loadIncreasePct).toBe(37);
    expect(r.loadWarning).toBe(true);
    expect(analyzeRun({ ...base, weekDistanceM: 33000 }).loadWarning).toBe(false);
  });
  it("skips load comparison without history", () => expect(analyzeRun({ ...base, prev4WeekAvgM: 0 }).loadIncreasePct).toBeNull());
});
