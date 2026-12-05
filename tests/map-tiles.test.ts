import { describe, expect, it } from "vitest";
import { fitMap, tileUrl, worldPx } from "@/lib/map-tiles";

describe("map tiles", () => {
  const route: [number, number][] = [[100.5, 13.73], [100.52, 13.74], [100.53, 13.725]];
  it("fits the route inside the box and covers the canvas with tiles", () => {
    const box = { cx: 540, cy: 760, w: 860, h: 1000 };
    const f = fitMap(route, { width: 1080, height: 1920 }, box);
    const pts = route.map(f.project);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(860);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(300); // zoomed in, not tiny
    expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(540, 5);
    expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(760, 5);
    expect(f.tiles.some((t) => t.dx <= 0 && t.dy <= 0)).toBe(true);
    expect(f.tiles.some((t) => t.dx + 512 >= 1080 && t.dy + 512 >= 1920)).toBe(true);
  });
  it("mercator and urls", () => {
    expect(worldPx([0, 0], 0)).toEqual([256, 256]);
    expect(tileUrl("dark", 15, 3, 4)).toBe("https://d.basemaps.cartocdn.com/dark_all/15/3/4@2x.png");
  });
});
