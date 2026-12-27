// Story-sticker templates for sharing a run. Everything is drawn on a 1080×1920 canvas from the
// run's own data; a template is only offered when its data exists (route, splits, elevation, place).
import { duration, km, pace, thDate } from "@/lib/format";
import { MAP_CREDIT, fitMap } from "@/lib/map-tiles";
import { paintFill, themeFor, type Fill } from "@/lib/share-bg";

export const W = 1080, H = 1920;
export const MAP_BOX = { cx: W / 2, cy: 760, w: 860, h: 1000 };
type LngLat = [number, number];
export type Lang = "en" | "th";

export type ShareRun = {
  title: string;
  startedAt: string;
  distanceM: number;
  seconds: number;
  route: LngLat[];
  splits: { km: number; pace: number }[];
  elevGain: number | null;
  elevMax: number | null;
  place: string | null;
};

export type TemplateId = "map" | "stack" | "route" | "overlay" | "side" | "routeRow" | "list" | "row" | "grid" | "stackFull" | "splits" | "start" | "place" | "card";

export const TEMPLATES: { id: TemplateId; label: string; needs?: "route" | "splits" | "elev" | "place"; route?: boolean; numbers?: boolean; caption?: boolean; lang?: boolean }[] = [
  { id: "map", label: "แผนที่ + ข้อมูล", needs: "route", route: true, numbers: true, caption: true, lang: true },
  { id: "stack", label: "ตัวเลขกลางภาพ", numbers: true, caption: true, lang: true },
  { id: "overlay", label: "เส้นทางซ้อนตัวเลข", needs: "route", route: true, numbers: true, lang: true },
  { id: "route", label: "เส้นทางอย่างเดียว", needs: "route", route: true, caption: true },
  { id: "side", label: "เส้นทาง + ข้อมูลข้าง", needs: "route", route: true, numbers: true, lang: true },
  { id: "routeRow", label: "เส้นทางบน ข้อมูลล่าง", needs: "route", route: true, numbers: true, lang: true },
  { id: "list", label: "เส้นทาง + รายการ", needs: "route", route: true, numbers: true, lang: true },
  { id: "row", label: "แถวข้อมูล", numbers: true, lang: true },
  { id: "grid", label: "ข้อมูล + ความสูง", needs: "elev", numbers: true, lang: true },
  { id: "stackFull", label: "ตัวเลขครบ 5 ค่า", needs: "elev", numbers: true, lang: true },
  { id: "splits", label: "เพซต่อกม.", needs: "splits", route: true, numbers: true, lang: true },
  { id: "start", label: "เวลาเริ่มต้น", numbers: true, lang: true },
  { id: "place", label: "สถานที่", needs: "place", numbers: true, lang: true },
  { id: "card", label: "ตัวเลขใหญ่ชิดซ้าย", numbers: true, caption: true },
];

export function availableTemplates(run: ShareRun) {
  return TEMPLATES.filter((t) =>
    t.needs === "route" ? run.route.length > 1
      : t.needs === "splits" ? run.splits.length > 0
        : t.needs === "elev" ? run.elevGain != null
          : t.needs === "place" ? Boolean(run.place)
            : true);
}

export type DrawOpts = {
  fill: Fill;
  routeColor: string | null;
  numColor: string | null;
  lang: Lang;
  pace: boolean;
  caption: boolean;
  /** Pre-rendered map tiles for the "map" template (null while loading or when it failed). */
  mapImg: CanvasImageSource | null;
  /** The crew's logo and name, drawn in the top-left corner when set. */
  badge?: { name: string; img: CanvasImageSource | null } | null;
};

/** First letter for a placeholder logo: skips Thai leading vowels (เ แ โ ใ ไ). */
export const initialOf = (name: string) => [...name.trim()].find((ch) => !/[\u0e40-\u0e44\s]/.test(ch)) ?? "W";

/** Crew logo (or its first letter) and name, top-left. */
export function drawBadge(ctx: CanvasRenderingContext2D, b: { name: string; img: CanvasImageSource | null }, shadow: boolean, ink = "#ffffff", x = 56, y = 64, size = 96) {
  ctx.save();
  if (shadow) { ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 18; }
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, size * 0.26);
  ctx.fillStyle = "#c6f432";
  ctx.fill();
  ctx.shadowBlur = 0;
  if (b.img) {
    ctx.save(); ctx.clip();
    const iw = (b.img as HTMLImageElement).naturalWidth || size, ih = (b.img as HTMLImageElement).naturalHeight || size;
    const k = Math.max(size / iw, size / ih);
    ctx.drawImage(b.img, x + (size - iw * k) / 2, y + (size - ih * k) / 2, iw * k, ih * k);
    ctx.restore();
  } else {
    ctx.fillStyle = "#0b0d0c"; ctx.font = `800 ${size * 0.5}px Kanit, 'IBM Plex Sans Thai', sans-serif`; ctx.textAlign = "center";
    ctx.fillText(initialOf(b.name), x + size / 2, y + size * 0.68);
  }
  if (shadow) { ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 14; }
  ctx.fillStyle = ink; ctx.textAlign = "left"; ctx.font = `700 ${Math.round(size * 0.42)}px 'IBM Plex Sans Thai', Kanit, sans-serif`;
  const name = b.name.length > 24 ? b.name.slice(0, 23) + "…" : b.name;
  ctx.fillText(name, x + size + 24, y + size * 0.64);
  ctx.restore();
}

const WING_PATH = "M92 140H152L190 278L224 172H272L306 278L344 140H404L340 362H284L248 248L212 362H156Z";

export function hms(total: number, lang: Lang) {
  const s = Math.max(0, Math.round(total));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  if (lang === "th") return h ? `${h} ชม. ${two(m)} นาที` : `${m} นาที ${two(sec)} วิ`;
  return h ? `${h}h ${two(m)}m` : `${m}m ${two(sec)}s`;
}

const LABELS = {
  en: { d: "Distance", p: "Pace", t: "Time", g: "Elev Gain", x: "Max Elev", s: "Start time", sp: "Pace per km", km: "km", pk: "/km", m: "m" },
  th: { d: "ระยะทาง", p: "เพซ", t: "เวลา", g: "สูงสะสม", x: "ระดับความสูงสูงสุด", s: "เวลาเริ่มต้น", sp: "เพซต่อกม.", km: "กม.", pk: "/กม.", m: "ม." },
};

/** Largest font size ≤ max at which `s` fits in `width` (bold Kanit). */
function fitSize(ctx: CanvasRenderingContext2D, s: string, width: number, max: number) {
  ctx.font = `700 ${max}px Kanit, sans-serif`;
  const w = ctx.measureText(s).width;
  return w <= width ? max : Math.max(28, Math.floor((max * width) / w));
}

export function drawTemplate(ctx: CanvasRenderingContext2D, id: TemplateId, run: ShareRun, o: DrawOpts) {
  const onMap = id === "map";
  const base = onMap ? { ink: "#ffffff", hero: "#c6f432", sub: "#dfe5e1", route: "#c6f432" } : themeFor(o.fill);
  const t = { ...base, route: o.routeColor ?? base.route };
  const clear = o.fill.kind === "clear";
  const shadow = clear || onMap;
  const num = (fallback: string) => o.numColor ?? fallback;
  const L = LABELS[o.lang];
  const labelFont = (px: number) => (o.lang === "en" ? `600 ${px}px Kanit, sans-serif` : `600 ${px}px 'IBM Plex Sans Thai', sans-serif`);
  const numFont = (px: number) => `700 ${px}px Kanit, sans-serif`;
  const paceStr = `${pace(run.seconds / Math.max(run.distanceM / 1000, 0.001))} ${L.pk}`;
  const valueColor = num(clear ? t.ink : t.hero);

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (!onMap) paintFill(ctx, o.fill, W, H);
  ctx.textBaseline = "alphabetic";

  const text = (s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "center") => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    if (shadow) { ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 18; }
    ctx.fillText(s, x, y);
    ctx.shadowBlur = 0;
  };
  const logo = (x: number, y: number, size = 92, align: "center" | "left" = "center", mark = t.hero, ink = t.ink) => {
    const markScale = (size * 0.8) / 270, markW = 440 * markScale;
    ctx.font = `italic 800 ${size}px Kanit, sans-serif`;
    const wordW = ctx.measureText("Wing").width;
    const gap = size * 0.2, lx = align === "center" ? x - (markW + gap + wordW) / 2 : x;
    ctx.save();
    if (shadow) { ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 18; }
    ctx.translate(lx, y + size * 0.09);
    ctx.scale(markScale, markScale);
    ctx.translate(-10, -112);
    ctx.transform(1, 0, Math.tan((-11 * Math.PI) / 180), 1, 0, 0);
    ctx.translate(6, 0);
    ctx.fillStyle = mark;
    const p = new Path2D(WING_PATH);
    p.rect(372, 310, 52, 52);
    ctx.fill(p);
    ctx.restore();
    text("Wing", lx + markW + gap, y + size * 0.89, `italic 800 ${size}px Kanit, sans-serif`, ink, "left");
  };
  const routeIn = (cx: number, cy: number, bw: number, bh: number, width: number) => {
    if (run.route.length < 2) return;
    const lats = run.route.map((p) => p[1]), lngs = run.route.map((p) => p[0]);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
    const rw = Math.max((maxLng - minLng) * k, 1e-6), rh = Math.max(maxLat - minLat, 1e-6);
    const sc = Math.min(bw / rw, bh / rh);
    const ox = cx - (rw * sc) / 2, oy = cy + (rh * sc) / 2;
    ctx.beginPath();
    run.route.forEach((p, i) => {
      const px = ox + (p[0] - minLng) * k * sc, py = oy - (p[1] - minLat) * sc;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = t.route; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.lineCap = "round";
    if (shadow) { ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = 20; }
    ctx.stroke();
    ctx.shadowBlur = 0;
  };
  const caption = () => { const c = `${run.title} · ${thDate(run.startedAt)}`; return c.length > 42 ? c.slice(0, 41) + "…" : c; };
  const basic = (): [string, string][] => {
    const r: [string, string][] = [[L.d, `${km(run.distanceM)} ${L.km}`]];
    if (o.pace) r.push([L.p, paceStr]);
    r.push([L.t, hms(run.seconds, o.lang)]);
    return r;
  };
  const full = (): [string, string][] => {
    const r = basic();
    if (run.elevGain != null) r.push([L.g, `${Math.round(run.elevGain)} ${L.m}`]);
    if (run.elevMax != null) r.push([L.x, `${Math.round(run.elevMax)} ${L.m}`]);
    return r;
  };
  // Label above value, rows centred on the canvas.
  const stack = (rows: [string, string][], top: number, row: number, label: number, value: number) => {
    let y = top;
    for (const [l, v] of rows) {
      text(l, W / 2, y + label, labelFont(label), t.ink);
      text(v, W / 2, y + label + value * 0.98, numFont(value), valueColor);
      y += row;
    }
    return y;
  };
  // Evenly spaced columns: label over value.
  const columns = (cols: [string, string][], x0: number, x1: number, y: number, label: number, value: number, align: CanvasTextAlign = "left") => {
    const cw = (x1 - x0) / 3;
    cols.forEach(([l, v], i) => {
      const x = align === "center" ? x0 + cw * i + cw / 2 : x0 + cw * i;
      text(l, x, y, labelFont(label), t.ink, align);
      text(v, x, y + value * 1.05, numFont(fitSize(ctx, v, cw - 16, value)), valueColor, align);
    });
  };

  switch (id) {
    case "map": {
      if (o.mapImg) ctx.drawImage(o.mapImg, 0, 0, W, H);
      else { ctx.fillStyle = "#1b1d1c"; ctx.fillRect(0, 0, W, H); }
      if (run.route.length > 1) {
        const pts = run.route.map(fitMap(run.route, { width: W, height: H }, MAP_BOX).project);
        const line = (color: string, width: number) => {
          ctx.beginPath();
          pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke();
        };
        line("rgba(0,0,0,.55)", 24);
        line(t.route, 13);
        const dot = ([x, y]: [number, number], f: string) => { ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.fillStyle = f; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = "#fff"; ctx.stroke(); };
        dot(pts[0], "#2fbf71");
        dot(pts[pts.length - 1], "#ef4444");
      }
      const g = ctx.createLinearGradient(0, H * 0.58, 0, H);
      g.addColorStop(0, "rgba(5,7,6,0)"); g.addColorStop(0.35, "rgba(5,7,6,.78)"); g.addColorStop(1, "rgba(5,7,6,.94)");
      ctx.fillStyle = g; ctx.fillRect(0, H * 0.58, W, H * 0.42);
      const cols = basic();
      const cw = (W - 120) / cols.length;
      let y = H - 430;
      if (o.caption) { text(caption(), W / 2, y - 40, "500 40px 'IBM Plex Sans Thai', sans-serif", "#ffffff"); y += 20; }
      cols.forEach(([l, v], i) => {
        const x = 60 + cw * i + cw / 2;
        text(l, x, y + 50, labelFont(44), "#dfe5e1");
        text(v, x, y + 150, numFont(fitSize(ctx, v, cw - 24, cols.length > 2 ? 76 : 96)), num(i === 0 ? "#c6f432" : "#ffffff"));
      });
      logo(W / 2, H - 200, 92, "center", "#c6f432", "#ffffff");
      if (o.mapImg) text(MAP_CREDIT, W - 36, H - 30, "500 22px sans-serif", "rgba(255,255,255,.7)", "right");
      break;
    }
    case "stack": {
      const rows = basic();
      const total = rows.length * 230 + 70 + 110 + (o.caption ? 70 : 0);
      const y = stack(rows, Math.max(140, (H - total) / 2), 230, 46, 128) + 70;
      logo(W / 2, y);
      if (o.caption) text(caption(), W / 2, y + 166, "500 36px 'IBM Plex Sans Thai', sans-serif", t.sub);
      break;
    }
    case "stackFull": {
      const rows = full();
      const total = rows.length * 175 + 60 + 90;
      const y = stack(rows, (H - total) / 2, 175, 38, 96) + 50;
      logo(W / 2, y, 76);
      break;
    }
    case "overlay": {
      ctx.globalAlpha = 0.85;
      routeIn(W / 2, H / 2, 820, 980, 24);
      ctx.globalAlpha = 1;
      const rows = full();
      const total = rows.length * 175;
      stack(rows, (H - total) / 2, 175, 38, 96);
      logo(W / 2, (H + total) / 2 + 60, 76);
      break;
    }
    case "route": {
      const RB = o.caption ? 1180 : 1260;
      routeIn(W / 2, 140 + RB / 2 + 60, 860, RB, 20);
      let y = 140 + RB + 160;
      if (o.caption) { text(caption(), W / 2, y, "500 40px 'IBM Plex Sans Thai', sans-serif", t.sub); y += 50; }
      logo(W / 2, y);
      break;
    }
    case "side": {
      routeIn(300, H / 2, 400, 640, 18);
      logo(560, 720, 76, "left");
      let y = 880;
      for (const [l, v] of basic()) {
        text(l, 560, y, labelFont(36), t.ink, "left");
        text(v, 560, y + 80, numFont(76), valueColor, "left");
        y += 170;
      }
      break;
    }
    case "routeRow": {
      routeIn(W / 2, 680, 840, 640, 18);
      logo(W / 2, 1120, 80);
      columns(basic(), 90, 990, 1300, 34, 64, "center");
      break;
    }
    case "list": {
      routeIn(W / 2, 600, 780, 560, 18);
      logo(150, 1010, 64, "left");
      let y = 1150;
      for (const [l, v] of full()) {
        text(l, 150, y, labelFont(36), t.ink, "left");
        text(v, 930, y, "600 40px Kanit, sans-serif", valueColor, "right");
        ctx.font = labelFont(36);
        const from = 150 + ctx.measureText(l).width + 20;
        ctx.font = "600 40px Kanit, sans-serif";
        const to = 930 - ctx.measureText(v).width - 20;
        ctx.fillStyle = t.sub;
        for (let x = from; x < to; x += 18) { ctx.beginPath(); ctx.arc(x, y - 10, 3, 0, Math.PI * 2); ctx.fill(); }
        y += 78;
      }
      break;
    }
    case "row": {
      logo(100, 780, 100, "left");
      columns(basic(), 100, 1010, 990, 38, 80);
      break;
    }
    case "grid": {
      logo(100, 700, 100, "left");
      const rows = full();
      columns(rows.slice(0, 3), 100, 1010, 910, 38, 80);
      if (rows.length > 3) columns(rows.slice(3) as [string, string][], 100, 1010, 1110, 38, 80);
      break;
    }
    case "splits": {
      const rows = run.splits.slice(0, 30);
      const fastest = Math.min(...rows.map((r) => r.pace));
      const rh = Math.min(64, 1000 / rows.length);
      const top = (H - (rh * rows.length + 260)) / 2;
      text(L.sp, 140, top + 50, `700 54px ${o.lang === "en" ? "Kanit" : "'IBM Plex Sans Thai'"}, sans-serif`, t.ink, "left");
      let y = top + 110;
      const fs = Math.max(20, Math.min(36, rh * 0.6));
      rows.forEach((r, i) => {
        const label = r.km < 0.95 ? r.km.toFixed(1) : String(i + 1);
        text(label, 140, y + rh * 0.66, `500 ${fs}px Kanit, sans-serif`, t.ink, "left");
        const len = 560 * (fastest / Math.max(r.pace, 1));
        ctx.beginPath();
        ctx.lineCap = "round";
        ctx.lineWidth = rh * 0.56;
        ctx.strokeStyle = t.route;
        ctx.moveTo(240, y + rh / 2);
        ctx.lineTo(240 + Math.max(len, 20), y + rh / 2);
        if (shadow) { ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 12; }
        ctx.stroke();
        ctx.shadowBlur = 0;
        text(pace(r.pace), 940, y + rh * 0.66, `600 ${fs}px Kanit, sans-serif`, num(t.ink), "right");
        y += rh;
      });
      logo(W / 2, y + 60, 64);
      break;
    }
    case "start": {
      const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(run.startedAt));
      text(L.s, W / 2, 800, labelFont(42), t.ink);
      const pw = 640, ph = 210, px = (W - pw) / 2, py = 850;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, ph / 2);
      ctx.lineWidth = 6;
      ctx.strokeStyle = t.ink;
      if (shadow) { ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = 16; }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.save();
      ctx.translate(px + 70, py + 62);
      ctx.scale(0.3, 0.3);
      ctx.translate(-10, -112);
      ctx.transform(1, 0, Math.tan((-11 * Math.PI) / 180), 1, 0, 0);
      ctx.fillStyle = t.route;
      ctx.fill(new Path2D(WING_PATH));
      ctx.restore();
      text(time, px + pw / 2 + 60, py + ph / 2 + 50, `italic 800 140px Kanit, sans-serif`, valueColor);
      logo(W / 2, py + ph + 50, 64);
      break;
    }
    case "place": {
      const words = (run.place ?? "").trim();
      ctx.font = "600 84px 'IBM Plex Sans Thai', Kanit, sans-serif";
      const lines: string[] = [];
      let cur = "";
      for (const w of words.split(/(\s+)/)) {
        if (ctx.measureText(cur + w).width > 720 && cur.trim()) { lines.push(cur.trim()); cur = w.trimStart(); } else cur += w;
      }
      if (cur.trim()) lines.push(cur.trim());
      const shown = lines.slice(0, 3);
      let y = H / 2 - (shown.length * 100) / 2;
      ctx.save();
      ctx.translate(170, y - 30);
      ctx.scale(0.22, 0.22);
      ctx.translate(-10, -112);
      ctx.transform(1, 0, Math.tan((-11 * Math.PI) / 180), 1, 0, 0);
      ctx.fillStyle = t.route;
      ctx.fill(new Path2D(WING_PATH));
      ctx.restore();
      for (const l of shown) { y += 100; text(l, 290, y, "600 84px 'IBM Plex Sans Thai', Kanit, sans-serif", valueColor, "left"); }
      ctx.fillStyle = t.ink;
      ctx.fillRect(290, y + 40, 600, 4);
      logo(290, y + 70, 52, "left");
      text(thDate(run.startedAt), 890, y + 112, labelFont(32), t.ink, "right");
      break;
    }
    case "card": {
      let y = H - 120;
      const x0 = 96;
      text("One Platform. Every Run.", x0, y, "500 34px 'IBM Plex Sans Thai', sans-serif", t.sub, "left");
      y -= 70;
      if (o.caption) { text(caption(), x0, y, "500 40px 'IBM Plex Sans Thai', sans-serif", t.ink, "left"); y -= 80; }
      text("เวลา", x0, y - 92, "600 30px 'IBM Plex Sans Thai', sans-serif", t.sub, "left");
      text(duration(run.seconds), x0, y, "600 84px Kanit, sans-serif", num(t.ink), "left");
      if (o.pace) {
        text("เพซเฉลี่ย", x0 + 400, y - 92, "600 30px 'IBM Plex Sans Thai', sans-serif", t.sub, "left");
        text(`${pace(run.seconds / Math.max(run.distanceM / 1000, 0.001))} /กม.`, x0 + 400, y, "600 84px Kanit, sans-serif", num(t.ink), "left");
      }
      y -= 170;
      text(`${km(run.distanceM)}`, x0, y, "italic 800 260px Kanit, sans-serif", num(t.hero), "left");
      ctx.font = "italic 800 260px Kanit, sans-serif";
      const wNum = ctx.measureText(km(run.distanceM)).width;
      text("กม.", x0 + wNum + 20, y, "600 70px Kanit, sans-serif", num(t.hero), "left");
      text("ระยะทาง", x0, y - 250, "600 34px 'IBM Plex Sans Thai', sans-serif", t.sub, "left");
      logo(x0, 140, 72, "left");
      break;
    }
  }
  if (o.badge && id !== "card") drawBadge(ctx, o.badge, shadow, onMap ? "#ffffff" : t.ink);
  ctx.restore();
}

export type ShareGroup = { name: string; logo?: string | null; crew?: boolean; members: { name: string; distance_m: number; seconds: number }[] };
export type TeamId = "teamMap" | "teamRoute" | "teamBoard";
export const TEAM_TEMPLATES: { id: TeamId; label: string; needsRoute?: boolean }[] = [
  { id: "teamMap", label: "แผนที่ + อันดับ", needsRoute: true },
  { id: "teamRoute", label: "เส้นทาง + อันดับ", needsRoute: true },
  { id: "teamBoard", label: "ตารางอันดับ" },
];

/** Crew or group pictures: logo and name, totals, the top runners, and optionally my route or the map. */
export function drawTeam(ctx: CanvasRenderingContext2D, id: TeamId, run: ShareRun, group: ShareGroup, o: DrawOpts & { logoImg: CanvasImageSource | null }) {
  const onMap = id === "teamMap";
  const base = onMap ? { ink: "#ffffff", hero: "#c6f432", sub: "#dfe5e1", route: "#c6f432" } : themeFor(o.fill);
  const t = { ...base, route: o.routeColor ?? base.route };
  const shadow = o.fill.kind === "clear" || onMap;
  const num = (f: string) => o.numColor ?? f;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (onMap) {
    if (o.mapImg) ctx.drawImage(o.mapImg, 0, 0, W, H); else { ctx.fillStyle = "#1b1d1c"; ctx.fillRect(0, 0, W, H); }
  } else paintFill(ctx, o.fill, W, H);
  const text = (s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "left") => {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align;
    if (shadow) { ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 16; }
    ctx.fillText(s, x, y); ctx.shadowBlur = 0;
  };
  // Route: on the map in true position, else its shape in a box.
  const stroke = (pts: [number, number][], width: number) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    if (onMap) { ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = width + 11; ctx.stroke(); }
    ctx.strokeStyle = t.route; ctx.lineWidth = width;
    if (shadow && !onMap) { ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = 18; }
    ctx.stroke(); ctx.shadowBlur = 0;
  };
  if (onMap && run.route.length > 1) stroke(run.route.map(fitMap(run.route, { width: W, height: H }, { cx: W / 2, cy: 700, w: 860, h: 820 }).project), 13);
  if (id === "teamRoute" && run.route.length > 1) {
    const lats = run.route.map((p) => p[1]), lngs = run.route.map((p) => p[0]);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
    const rw = Math.max((maxLng - minLng) * k, 1e-6), rh = Math.max(maxLat - minLat, 1e-6);
    const sc = Math.min(820 / rw, 700 / rh), ox = W / 2 - (rw * sc) / 2, oy = 620 + (rh * sc) / 2;
    stroke(run.route.map((p) => [ox + (p[0] - minLng) * k * sc, oy - (p[1] - minLat) * sc] as [number, number]), 18);
  }
  if (onMap) {
    const g = ctx.createLinearGradient(0, H * 0.5, 0, H);
    g.addColorStop(0, "rgba(5,7,6,0)"); g.addColorStop(0.3, "rgba(5,7,6,.8)"); g.addColorStop(1, "rgba(5,7,6,.95)");
    ctx.fillStyle = g; ctx.fillRect(0, H * 0.5, W, H * 0.5);
  }
  drawBadge(ctx, { name: group.name, img: o.logoImg }, shadow, t.ink, 64, 72, 112);

  const fin = [...group.members].sort((a, b) => b.distance_m - a.distance_m);
  const total = fin.reduce((a, m) => a + m.distance_m, 0);
  const rows = fin.slice(0, id === "teamBoard" ? 8 : 5);
  const rowH = 92;
  let y = H - 150 - rows.length * rowH;
  if (id === "teamBoard") y = Math.max(560, y);
  // Totals over the list.
  text(`${km(total, 1)}`, 64, y - 70, "italic 800 150px Kanit, sans-serif", num(t.hero));
  ctx.font = "italic 800 150px Kanit, sans-serif";
  const tw = ctx.measureText(`${km(total, 1)}`).width;
  text("กม. รวม", 84 + tw, y - 78, "600 44px 'IBM Plex Sans Thai', sans-serif", t.ink);
  text(`${fin.length} คน · ${thDate(run.startedAt)}`, 64, y - 10, "500 38px 'IBM Plex Sans Thai', sans-serif", t.sub);
  y += 30;
  rows.forEach((m, i) => {
    const yy = y + i * rowH + 60;
    text(String(i + 1), 64, yy, "italic 800 54px Kanit, sans-serif", i < 3 ? num(t.hero) : t.sub);
    text(m.name.length > 14 ? m.name.slice(0, 13) + "…" : m.name, 140, yy, "500 46px 'IBM Plex Sans Thai', sans-serif", t.ink);
    if (o.pace) text(`${pace(m.seconds / Math.max(m.distance_m / 1000, 0.001))}/กม.`, W - 330, yy, "500 38px Kanit, sans-serif", t.sub, "right");
    text(`${km(m.distance_m, 1)} กม.`, W - 64, yy, "700 48px Kanit, sans-serif", num(t.ink), "right");
  });
  // Wing logo, bottom right.
  const markScale = 50 / 270;
  ctx.save();
  ctx.translate(W - 290, H - 110);
  ctx.scale(markScale, markScale);
  ctx.translate(-10, -112);
  ctx.transform(1, 0, Math.tan((-11 * Math.PI) / 180), 1, 0, 0);
  const pth = new Path2D(WING_PATH); pth.rect(372, 310, 52, 52);
  ctx.fillStyle = "#c6f432"; ctx.fill(pth);
  ctx.restore();
  text("Wing", W - 190, H - 62, "italic 800 62px Kanit, sans-serif", t.ink);
  if (onMap && o.mapImg) text(MAP_CREDIT, 64, H - 40, "500 22px sans-serif", "rgba(255,255,255,.7)");
  ctx.restore();
}
