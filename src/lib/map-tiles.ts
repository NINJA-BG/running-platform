// Web-Mercator math for drawing a run on a map inside a canvas, using @2x raster tiles (512px).
export type LngLat = [number, number];
export const TILE = 512;

export function worldPx(p: LngLat, z: number): [number, number] {
  const n = TILE * 2 ** z;
  const lat = Math.max(-85.05, Math.min(85.05, p[1])) * (Math.PI / 180);
  return [((p[0] + 180) / 360) * n, ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n];
}

export type MapFit = {
  z: number;
  /** Canvas pixel position of a coordinate. */
  project: (p: LngLat) => [number, number];
  tiles: { x: number; y: number; dx: number; dy: number }[];
};

/**
 * Picks the closest zoom where the route fits in `box` (w×h, centred at cx,cy on a canvas of
 * width×height) and lists the tiles that cover the canvas.
 */
export function fitMap(route: LngLat[], canvas: { width: number; height: number }, box: { cx: number; cy: number; w: number; h: number }): MapFit {
  let z = 17;
  for (; z > 2; z--) {
    const pts = route.map((p) => worldPx(p, z));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    if (Math.max(...xs) - Math.min(...xs) <= box.w && Math.max(...ys) - Math.min(...ys) <= box.h) break;
  }
  const pts = route.map((p) => worldPx(p, z));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const ox = mx - box.cx, oy = my - box.cy; // world px at canvas (0,0)
  const max = 2 ** z;
  const tiles: MapFit["tiles"] = [];
  for (let ty = Math.floor(oy / TILE); ty <= Math.floor((oy + canvas.height) / TILE); ty++) {
    if (ty < 0 || ty >= max) continue;
    for (let tx = Math.floor(ox / TILE); tx <= Math.floor((ox + canvas.width) / TILE); tx++) {
      tiles.push({ x: ((tx % max) + max) % max, y: ty, dx: tx * TILE - ox, dy: ty * TILE - oy });
    }
  }
  return { z, tiles, project: (p) => { const [x, y] = worldPx(p, z); return [x - ox, y - oy]; } };
}

export type MapTone = "dark" | "light";
// OpenStreetMap's own tiles (256 px, CORS-enabled, credit required). CARTO's free basemaps now
// stamp "API KEY REQUIRED" on every tile, so they are not used.
export function tileUrl(_tone: MapTone, z: number, x: number, y: number) {
  return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}
/** Draws one tile into its 512 px slot; the dark tone is the light map inverted to a night look. */
export function drawTile(ctx: CanvasRenderingContext2D, im: CanvasImageSource, dx: number, dy: number, tone: MapTone) {
  ctx.save();
  if (tone === "dark") ctx.filter = "invert(1) hue-rotate(180deg) brightness(0.92) contrast(0.88) saturate(0.6)";
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(im, dx, dy, TILE, TILE);
  ctx.restore();
}
export const MAP_CREDIT = "© OpenStreetMap contributors";
