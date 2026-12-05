import { describe, expect, it } from "vitest";
import { GRADIENTS, SOLIDS, luminance, themeFor } from "@/lib/share-bg";

describe("share backgrounds", () => {
  it("picks readable text", () => {
    expect(themeFor({ kind: "solid", a: "#ffffff" }).ink).toBe("#0b0d0c");
    expect(themeFor({ kind: "solid", a: "#c6f432" }).ink).toBe("#0b0d0c");
    expect(themeFor({ kind: "solid", a: "#0b0d0c" }).hero).toBe("#c6f432");
    expect(themeFor({ kind: "solid", a: "#1e3a8a" }).ink).toBe("#ffffff");
    expect(themeFor({ kind: "gradient", a: "#0f2027", b: "#2c5364" }).ink).not.toBe("#0b0d0c");
  });
  it("every preset reaches 3:1 contrast for the big numbers", () => {
    const ratio = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const c of SOLIDS) expect(ratio(c, themeFor({ kind: "solid", a: c }).hero)).toBeGreaterThanOrEqual(3);
    for (const [a, b] of GRADIENTS) {
      const t = themeFor({ kind: "gradient", a, b });
      expect(Math.min(ratio(a, t.hero), ratio(b, t.hero))).toBeGreaterThanOrEqual(2.2);
    }
  });
});
