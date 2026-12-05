// Backgrounds for share images: transparent, a solid colour, or a two-colour gradient.
export type Fill = { kind: "clear" } | { kind: "solid"; a: string } | { kind: "gradient"; a: string; b: string };

export const SOLIDS = ["#0b0d0c", "#c6f432", "#ffffff", "#1e3a8a", "#ef4444", "#f97316", "#6b987c", "#c5cace"];
// Colours offered for the route line and the numbers.
export const INKS = ["#c6f432", "#ffffff", "#0b0d0c", "#ffd60a", "#ff7a18", "#ef4444", "#f857a6", "#00c6ff", "#2fbf71"];

export const GRADIENTS: [string, string][] = [
  ["#ff7a18", "#af002d"],
  ["#00c6ff", "#0072ff"],
  ["#c6f432", "#2fbf71"],
  ["#0f2027", "#2c5364"],
  ["#f857a6", "#ff5858"],
  ["#38423a", "#030404"],
];

function rgb(hex: string): [number, number, number] {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? "000000";
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}
/** WCAG relative luminance, 0 (black) … 1 (white). */
export function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function saturation(hex: string) {
  const c = rgb(hex);
  return Math.max(...c) - Math.min(...c);
}

export type Theme = { ink: string; hero: string; sub: string; route: string };
/** Text colours that stay readable on the fill. */
export function themeFor(fill: Fill): Theme {
  if (fill.kind === "clear") return { ink: "#ffffff", hero: "#c6f432", sub: "#e8ece9", route: "#c6f432" };
  const cs = fill.kind === "solid" ? [fill.a] : [fill.a, fill.b];
  // Black or white text: whichever keeps the better contrast at the worst point of the fill.
  const onBlack = Math.min(...cs.map((c) => (luminance(c) + 0.05) / 0.05));
  const onWhite = Math.min(...cs.map((c) => 1.05 / (luminance(c) + 0.05)));
  const vivid = cs.some((c) => saturation(c) >= 0.25);
  // On vivid colours white looks better; keep it whenever big text still reaches 3:1.
  if (onBlack > onWhite && !(vivid && onWhite >= 3)) return { ink: "#0b0d0c", hero: "#0b0d0c", sub: "rgba(11,13,12,.72)", route: "#0b0d0c" };
  const neutral = cs.every((c) => saturation(c) < 0.25);
  return neutral
    ? { ink: "#f4f6f2", hero: "#c6f432", sub: "#a3aba6", route: "#c6f432" }
    : { ink: "#ffffff", hero: "#ffffff", sub: "rgba(255,255,255,.8)", route: "#ffffff" };
}

export function paintFill(ctx: CanvasRenderingContext2D, fill: Fill, w: number, h: number) {
  if (fill.kind === "clear") return;
  if (fill.kind === "solid") ctx.fillStyle = fill.a;
  else {
    const g = ctx.createLinearGradient(0, 0, w * 0.6, h);
    g.addColorStop(0, fill.a);
    g.addColorStop(1, fill.b);
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, w, h);
}

export function cssFill(fill: Fill) {
  return fill.kind === "solid" ? fill.a : fill.kind === "gradient" ? `linear-gradient(160deg, ${fill.a}, ${fill.b})` : undefined;
}
