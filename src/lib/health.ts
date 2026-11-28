// Basic post-run analysis from GPS data and the runner's profile. Estimates only, not medical advice.

export type HealthInput = {
  distanceM: number;
  movingSeconds: number;
  splits: number[]; // seconds per full km
  weightKg: number | null;
  typicalPaceS: number | null; // runner's average pace before this run
  weekDistanceM: number; // including this run
  prev4WeekAvgM: number;
};

export type HealthResult = {
  caloriesKcal: number | null;
  paceS: number | null;
  effort: "easy" | "moderate" | "hard" | null;
  paceVsTypicalS: number | null; // negative = faster than usual
  splitSpreadS: number | null;
  negativeSplit: boolean | null;
  halfDiffS: number | null; // second half minus first half, seconds per km
  loadIncreasePct: number | null;
  loadWarning: boolean;
};

export function analyzeRun(i: HealthInput): HealthResult {
  const paceS = i.distanceM >= 200 && i.movingSeconds > 0 ? i.movingSeconds / (i.distanceM / 1000) : null;
  // Running costs roughly 1 kcal per kg per km.
  const caloriesKcal = i.weightKg && i.distanceM > 0 ? Math.round(i.weightKg * (i.distanceM / 1000)) : null;

  let paceVsTypicalS: number | null = null;
  let effort: HealthResult["effort"] = null;
  if (paceS && i.typicalPaceS) {
    paceVsTypicalS = Math.round(paceS - i.typicalPaceS);
    effort = paceVsTypicalS <= -10 ? "hard" : paceVsTypicalS >= 15 ? "easy" : "moderate";
  }

  let splitSpreadS: number | null = null;
  let negativeSplit: boolean | null = null;
  let halfDiffS: number | null = null;
  if (i.splits.length >= 2) {
    splitSpreadS = Math.max(...i.splits) - Math.min(...i.splits);
    const half = Math.floor(i.splits.length / 2);
    const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
    const first = avg(i.splits.slice(0, half));
    const second = avg(i.splits.slice(i.splits.length - half));
    halfDiffS = Math.round(second - first);
    negativeSplit = halfDiffS < 0;
  }

  let loadIncreasePct: number | null = null;
  if (i.prev4WeekAvgM > 1000) {
    loadIncreasePct = Math.round(((i.weekDistanceM - i.prev4WeekAvgM) / i.prev4WeekAvgM) * 100);
  }
  const loadWarning = loadIncreasePct !== null && loadIncreasePct > 30;

  return { caloriesKcal, paceS, effort, paceVsTypicalS, splitSpreadS, negativeSplit, halfDiffS, loadIncreasePct, loadWarning };
}
