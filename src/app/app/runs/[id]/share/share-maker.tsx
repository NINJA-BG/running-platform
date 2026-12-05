"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { duration, km, pace, thDate } from "@/lib/format";
import type { LngLat } from "@/components/route-map";
import { GRADIENTS, INKS, SOLIDS, cssFill, paintFill, themeFor, type Fill } from "@/lib/share-bg";
import { MAP_CREDIT, fitMap, tileUrl, type MapTone } from "@/lib/map-tiles";

type Run = { title: string; startedAt: string; distanceM: number; seconds: number; route: LngLat[] };
type Group = { name: string; members: { name: string; distance_m: number; seconds: number }[] };
type Layout = "sticker" | "card";
type Mode = "map" | "route" | "stats";
type Lang = "en" | "th";

const WING_PATH = "M92 140H152L190 278L224 172H272L306 278L344 140H404L340 362H284L248 248L212 362H156Z";

function hms(total: number, lang: Lang) {
  const s = Math.max(0, Math.round(total));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  if (lang === "th") return h ? `${h} ชม. ${two(m)} นาที` : `${m} นาที ${two(sec)} วิ`;
  return h ? `${h}h ${two(m)}m ${two(sec)}s` : `${m}m ${two(sec)}s`;
}


const W = 1080, H = 1920;
const MAP_BOX = { cx: W / 2, cy: 760, w: 860, h: 1000 };

// Draws the map tiles behind a run once, so redraws (toggles) don't refetch.
async function loadMap(route: LngLat[], tone: MapTone): Promise<HTMLCanvasElement | null> {
  const fit = fitMap(route, { width: W, height: H }, MAP_BOX);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = tone === "dark" ? "#1b1d1c" : "#eceae4";
  ctx.fillRect(0, 0, W, H);
  const got = await Promise.all(fit.tiles.map((t) => new Promise<boolean>((res) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => { ctx.drawImage(im, t.dx, t.dy, 512, 512); res(true); };
    im.onerror = () => res(false);
    im.src = tileUrl(tone, fit.z, t.x, t.y);
  })));
  if (!got.some(Boolean)) return null;
  return c;
}

export function ShareMaker({ run, group, profileUrl }: { run: Run; group: Group | null; profileUrl: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fill, setFill] = useState<Fill>({ kind: "clear" });
  const clear = fill.kind === "clear";
  const [routeColor, setRouteColor] = useState<string | null>(null);
  const [numColor, setNumColor] = useState<string | null>(null);
  const [layout, setLayout] = useState<Layout>("sticker");
  const [lang, setLang] = useState<Lang>("en");
  const [src, setSrc] = useState<"me" | "group">("me");
  const [show, setShow] = useState({ route: true, pace: true, caption: false });
  const [msg, setMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const hasRoute = run.route.length > 1;
  const [mode, setMode] = useState<Mode>(hasRoute ? "map" : "stats");
  const [tone, setTone] = useState<MapTone>("dark");
  const [maps, setMaps] = useState<Partial<Record<MapTone, HTMLCanvasElement | "failed">>>({});
  const onMap = src === "me" && mode === "map" && hasRoute;
  const mapImg = maps[tone];

  useEffect(() => {
    if (!onMap || maps[tone]) return;
    let live = true;
    loadMap(run.route, tone).then((m) => { if (live) setMaps((x) => ({ ...x, [tone]: m ?? "failed" })); });
    return () => { live = false; };
  }, [onMap, tone, maps, run.route]);

  useEffect(() => {
    Promise.all([document.fonts.load("italic 800 80px Kanit"), document.fonts.load("600 60px Kanit"), document.fonts.load("500 40px 'IBM Plex Sans Thai'")])
      .catch(() => {}).finally(() => setReady(true));
  }, []);

  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    if (c.width !== W) { c.width = W; c.height = H; }
    const base = onMap ? { ink: "#ffffff", hero: "#c6f432", sub: "#dfe5e1", route: "#c6f432" } : themeFor(fill);
    const t = { ...base, route: routeColor ?? base.route };
    // Big numbers: the chosen colour, or the theme default.
    const num = (fallback: string) => numColor ?? fallback;
    ctx.clearRect(0, 0, W, H);
    if (!onMap) paintFill(ctx, fill, W, H);
    const shadow = clear || onMap;
    const text = (s: string, x: number, y: number, font: string, color: string) => {
      ctx.font = font;
      ctx.fillStyle = color;
      if (shadow) { ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 18; }
      ctx.fillText(s, x, y);
      ctx.shadowBlur = 0;
    };
    const drawRoute = (cx: number, cy: number, bw: number, bh: number, width: number) => {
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
      ctx.strokeStyle = t.route;
      ctx.lineWidth = width;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      if (shadow) { ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = 20; }
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    const L = lang === "en"
      ? { d: "Distance", p: "Pace", t: "Time", km: "km", pk: "/km" }
      : { d: "ระยะทาง", p: "เพซเฉลี่ย", t: "เวลา", km: "กม.", pk: "/กม." };
    const labelFont = lang === "en" ? "600 46px Kanit, sans-serif" : "600 44px 'IBM Plex Sans Thai', sans-serif";
    const paceStr = `${pace(run.seconds / Math.max(run.distanceM / 1000, 0.001))} ${L.pk}`;
    const drawLogo = (cx: number, y: number, color: string, ink: string) => {
      const markH = 74, markScale = markH / 270, markW = 440 * markScale;
      ctx.font = "italic 800 92px Kanit, sans-serif";
      const wordW = ctx.measureText("Wing").width;
      const gap = 18, lx = cx - (markW + gap + wordW) / 2;
      ctx.save();
      if (shadow) { ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 18; }
      ctx.translate(lx, y + 8);
      ctx.scale(markScale, markScale);
      ctx.translate(-10, -112);
      ctx.transform(1, 0, Math.tan((-11 * Math.PI) / 180), 1, 0, 0);
      ctx.translate(6, 0);
      ctx.fillStyle = color;
      const mark = new Path2D(WING_PATH);
      mark.rect(372, 310, 52, 52);
      ctx.fill(mark);
      ctx.restore();
      ctx.textAlign = "left";
      text("Wing", lx + markW + gap, y + 82, "italic 800 92px Kanit, sans-serif", ink);
    };
    const caption = () => { const cap = `${run.title} · ${thDate(run.startedAt)}`; return cap.length > 42 ? cap.slice(0, 41) + "…" : cap; };

    if (onMap) {
      // Full-bleed map with the route on it; numbers sit on a dark fade at the bottom.
      if (mapImg && mapImg !== "failed") ctx.drawImage(mapImg, 0, 0);
      else { ctx.fillStyle = "#1b1d1c"; ctx.fillRect(0, 0, W, H); }
      const fit = fitMap(run.route, { width: W, height: H }, MAP_BOX);
      const pts = run.route.map(fit.project);
      const line = (color: string, width: number) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke();
      };
      line("rgba(0,0,0,.55)", 24);
      line(t.route, 13);
      const dot = ([x, y]: [number, number], fill: string) => { ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = "#fff"; ctx.stroke(); };
      dot(pts[0], "#2fbf71");
      dot(pts[pts.length - 1], "#ef4444");
      const g = ctx.createLinearGradient(0, H * 0.58, 0, H);
      g.addColorStop(0, "rgba(5,7,6,0)"); g.addColorStop(0.35, "rgba(5,7,6,.78)"); g.addColorStop(1, "rgba(5,7,6,.94)");
      ctx.fillStyle = g; ctx.fillRect(0, H * 0.58, W, H * 0.42);
      const cols: [string, string][] = [[L.d, `${km(run.distanceM)} ${L.km}`]];
      if (show.pace) cols.push([L.p, paceStr]);
      cols.push([L.t, duration(run.seconds)]);
      const cw = (W - 120) / cols.length;
      ctx.textAlign = "center";
      let y = H - 430;
      if (show.caption) { text(caption(), W / 2, y - 40, "500 40px 'IBM Plex Sans Thai', sans-serif", "#ffffff"); y += 20; }
      cols.forEach(([l, v], i) => {
        const x = 60 + cw * i + cw / 2;
        text(l, x, y + 50, labelFont, "#dfe5e1");
        text(v, x, y + 150, `700 ${cols.length > 2 ? 76 : 96}px Kanit, sans-serif`, num(i === 0 ? "#c6f432" : "#ffffff"));
      });
      drawLogo(W / 2, H - 200, "#c6f432", "#ffffff");
      ctx.textAlign = "right";
      if (mapImg && mapImg !== "failed") text(MAP_CREDIT, W - 36, H - 30, "500 22px sans-serif", "rgba(255,255,255,.7)");
      ctx.textAlign = "left";
      return;
    }

    if (src === "me" && mode === "route") {
      // Only the route shape, big and centred, plus the logo.
      const RB = show.caption ? 1180 : 1260;
      drawRoute(W / 2, 140 + RB / 2 + 60, 860, RB, 20);
      let y = 140 + RB + 160;
      if (show.caption) { ctx.textAlign = "center"; text(caption(), W / 2, y, "500 40px 'IBM Plex Sans Thai', sans-serif", t.sub); y += 50; }
      drawLogo(W / 2, y, t.hero, t.ink);
      return;
    }

    if (layout === "sticker" && src === "me") {
      // Centered stack like a story sticker: label / big value ×3, route shape, logo.
      // Stats only, centred like a story sticker.
      const rows: [string, string][] = [[L.d, `${km(run.distanceM)} ${L.km}`]];
      if (show.pace) rows.push([L.p, paceStr]);
      rows.push([L.t, hms(run.seconds, lang)]);
      const ROW = 230, GAP = 70, LOGO = 110, CAP = show.caption ? 70 : 0;
      const total = rows.length * ROW + GAP + LOGO + CAP;
      let y = Math.max(140, (H - total) / 2);
      const cx = W / 2;
      ctx.textAlign = "center";
      for (const [label, value] of rows) {
        text(label, cx, y + 50, labelFont, t.ink);
        text(value, cx, y + 175, "700 128px Kanit, sans-serif", num(clear ? t.ink : t.hero));
        y += ROW;
      }
      y += GAP;
      drawLogo(cx, y, t.hero, t.ink);
      if (show.caption) {
        ctx.textAlign = "center";
        const cap = `${run.title} · ${thDate(run.startedAt)}`;
        text(cap.length > 42 ? cap.slice(0, 41) + "…" : cap, cx, y + LOGO + 56, "500 36px 'IBM Plex Sans Thai', sans-serif", t.sub);
      }
      ctx.textAlign = "left";
      return;
    }

    let y = H - 120;
    const x0 = 96;
    text("One Platform. Every Run.", x0, y, "500 34px 'IBM Plex Sans Thai', sans-serif", t.sub);
    y -= 70;
    if (show.caption) {
      const cap = src === "group" && group ? `${group.name} · ${thDate(run.startedAt)}` : `${run.title} · ${thDate(run.startedAt)}`;
      text(cap.length > 42 ? cap.slice(0, 41) + "…" : cap, x0, y, "500 40px 'IBM Plex Sans Thai', sans-serif", t.ink);
      y -= 80;
    }
    if (src === "group" && group) {
      const top = [...group.members].sort((a, b) => a.seconds / Math.max(a.distance_m, 1) - b.seconds / Math.max(b.distance_m, 1)).slice(0, 3).reverse();
      top.forEach((m, i) => {
        const rank = top.length - i;
        text(String(rank), x0, y, "700 64px Kanit, sans-serif", num(t.hero));
        text(m.name.length > 16 ? m.name.slice(0, 15) + "…" : m.name, x0 + 80, y, "500 50px 'IBM Plex Sans Thai', sans-serif", t.ink);
        ctx.textAlign = "right";
        text(`${km(m.distance_m, 1)} กม. · ${duration(m.seconds)}`, W - x0, y, "600 48px Kanit, sans-serif", num(t.ink));
        ctx.textAlign = "left";
        y -= 96;
      });
      const total = group.members.reduce((a, m) => a + m.distance_m, 0);
      text(`วิ่งกลุ่ม ${group.members.length} คน · รวม ${km(total, 1)} กม.`, x0, y, "600 38px 'IBM Plex Sans Thai', sans-serif", t.sub);
      y -= 60;
    } else {
      text("เวลา", x0, y - 60, "600 30px 'IBM Plex Sans Thai', sans-serif", t.sub);
      text(duration(run.seconds), x0, y, "600 84px Kanit, sans-serif", num(t.ink));
      if (show.pace) {
        text("เพซเฉลี่ย", x0 + 400, y - 60, "600 30px 'IBM Plex Sans Thai', sans-serif", t.sub);
        text(`${pace(run.seconds / Math.max(run.distanceM / 1000, 0.001))} /กม.`, x0 + 400, y, "600 84px Kanit, sans-serif", num(t.ink));
      }
      y -= 150;
      text(`${km(run.distanceM)}`, x0, y, "italic 800 260px Kanit, sans-serif", num(t.hero));
      ctx.font = "italic 800 260px Kanit, sans-serif";
      const wNum = ctx.measureText(km(run.distanceM)).width;
      text("กม.", x0 + wNum + 20, y, "600 70px Kanit, sans-serif", num(t.hero));
      text("ระยะทาง", x0, y - 250, "600 34px 'IBM Plex Sans Thai', sans-serif", t.sub);
      y -= 330;
    }
    if (src === "group" && show.route && run.route.length > 1) {
      const bh = Math.min(560, y - 200);
      drawRoute(x0 + 310, y - 40 - bh / 2, 620, bh, 14);
    }
  }, [fill, clear, routeColor, numColor, src, show, run, group, layout, lang, onMap, mapImg, mode]);

  useEffect(() => { if (ready) draw(); }, [ready, draw]);

  const fileName = `${src === "group" ? "group-run" : "run"}-${new Date(run.startedAt).toISOString().slice(0, 10)}.png`;

  async function blob(): Promise<Blob> {
    draw();
    return await new Promise((res, rej) => canvas.current!.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
  }

  async function save() {
    const b = await blob();
    const url = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setMsg(onMap ? `บันทึก ${fileName} แล้ว · 1080×1920 แผนที่ + ข้อมูล` : `บันทึก ${fileName} แล้ว · 1080×1920 ${clear ? "พื้นหลังโปร่งใส" : fill.kind === "solid" ? "พื้นสีล้วน" : "พื้นไล่สี"}`);
  }

  async function share() {
    const b = await blob();
    const file = new File([b], fileName, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: run.title });
        setMsg("แชร์แล้ว");
      } catch {}
      return;
    }
    if (profileUrl) {
      await navigator.clipboard?.writeText(location.origin + profileUrl).catch(() => {});
      setMsg("เครื่องนี้แชร์ไฟล์ตรงไม่ได้ คัดลอกลิงก์โปรไฟล์ของคุณแล้ว และบันทึกภาพไว้ให้แชร์เอง");
    } else {
      setMsg("เครื่องนี้แชร์ไฟล์ตรงไม่ได้ ระบบบันทึกภาพไว้ให้แชร์เอง");
    }
    save();
  }

  const chip = (on: boolean) => `min-h-11 rounded-xl border-[1.5px] px-3 text-[13px] font-semibold ${on ? "border-lime bg-lime-soft text-lime" : "border-line-2"}`;

  return (
    <div className="flex flex-col gap-3 px-5">
      {group && (
        <div role="group" aria-label="ข้อมูลที่แชร์" className="grid grid-cols-2 gap-1 rounded-xl bg-card p-1">
          {(["me", "group"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={src === k} onClick={() => setSrc(k)} className={`h-10 rounded-lg text-[13px] ${src === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{k === "me" ? "ผลของฉัน" : "สรุปกลุ่ม"}</button>
          ))}
        </div>
      )}
      {src === "me" && (
        <div role="group" aria-label="แชร์แบบไหน" className="grid grid-cols-3 gap-1 rounded-xl bg-card p-1">
          {([["map", "แผนที่ + ข้อมูล"], ["route", "เส้นทางอย่างเดียว"], ["stats", "ข้อมูลอย่างเดียว"]] as const).map(([k, l]) => (
            <button key={k} type="button" disabled={k !== "stats" && !hasRoute} aria-pressed={mode === k} onClick={() => setMode(k)} className={`min-h-11 rounded-lg px-1 text-[12.5px] leading-tight disabled:opacity-40 ${mode === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{l}</button>
          ))}
        </div>
      )}
      <div className={`relative mx-auto w-[234px] overflow-hidden rounded-2xl border border-line ${clear && !onMap ? "checker" : ""}`}>
        <canvas ref={canvas} width={W} height={H} className="block h-[416px] w-[234px]" role="img" aria-label="ตัวอย่างภาพที่จะบันทึก" />
        {onMap && !mapImg && <span className="absolute inset-0 flex items-center justify-center bg-ink/60 text-sm">กำลังโหลดแผนที่…</span>}
      </div>
      <p className="text-center text-xs text-muted">{onMap ? (mapImg === "failed" ? "โหลดแผนที่ไม่ได้ตอนนี้ ภาพจะมีแค่เส้นทางบนพื้นเข้ม" : "แผนที่จริงจาก OpenStreetMap พร้อมเส้นทางและข้อมูล") : !hasRoute && src === "me" ? "กิจกรรมนี้ไม่มีเส้นทาง GPS จึงแชร์ได้เฉพาะข้อมูล" : clear ? "ลายตารางคือส่วนโปร่งใส วางทับรูปใน Story ได้" : fill.kind === "solid" ? "พื้นสีล้วนทั้งภาพ สีตัวอักษรปรับให้อ่านง่ายเอง" : "พื้นไล่สีทั้งภาพ สีตัวอักษรปรับให้อ่านง่ายเอง"}</p>
      {src === "me" && mode === "stats" && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">จัดวาง</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["sticker", "กลางภาพ"], ["card", "ตัวเลขใหญ่ชิดซ้าย"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={layout === k} onClick={() => setLayout(k)} className={chip(layout === k)}>{l}</button>)}
          </div>
        </fieldset>
      )}
      {src === "me" && mode !== "route" && !(mode === "stats" && layout === "card") && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">ภาษาบนภาพ</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["en", "English"], ["th", "ไทย"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={lang === k} onClick={() => setLang(k)} className={chip(lang === k)}>{l}</button>)}
          </div>
        </fieldset>
      )}
      {onMap ? (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">สีแผนที่</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["dark", "มืด"], ["light", "สว่าง"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tone === k} onClick={() => setTone(k)} className={chip(tone === k)}>{l}</button>)}
          </div>
        </fieldset>
      ) : (
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">พื้นหลัง</legend>
        <div className="grid grid-cols-3 gap-2">
          {([["clear", "โปร่งใส"], ["solid", "สีล้วน"], ["gradient", "ไล่สี"]] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={fill.kind === k} onClick={() => setFill(k === "clear" ? { kind: "clear" } : k === "solid" ? { kind: "solid", a: fill.kind === "gradient" ? fill.a : SOLIDS[0] } : { kind: "gradient", a: GRADIENTS[0][0], b: GRADIENTS[0][1] })} className={chip(fill.kind === k)}>{l}</button>
          ))}
        </div>
        {fill.kind === "solid" && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            {SOLIDS.map((c) => (
              <button key={c} type="button" aria-label={`สี ${c}`} aria-pressed={fill.a === c} onClick={() => setFill({ kind: "solid", a: c })} style={{ background: c }} className={`size-10 rounded-full border border-line-2 ${fill.a === c ? "ring-2 ring-lime ring-offset-2 ring-offset-ink" : ""}`} />
            ))}
            <label className="relative flex size-10 cursor-pointer items-center justify-center rounded-full border border-dashed border-line-2 text-lg text-muted" title="เลือกสีเอง">
              <span aria-hidden="true">+</span><span className="sr-only">เลือกสีเอง</span>
              <input type="color" value={fill.a} onChange={(e) => setFill({ kind: "solid", a: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
            </label>
          </div>
        )}
        {fill.kind === "gradient" && (
          <>
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              {GRADIENTS.map(([a, b]) => (
                <button key={a + b} type="button" aria-label={`ไล่สี ${a} ถึง ${b}`} aria-pressed={fill.a === a && fill.b === b} onClick={() => setFill({ kind: "gradient", a, b })} style={{ background: cssFill({ kind: "gradient", a, b }) }} className={`size-10 rounded-full border border-line-2 ${fill.a === a && fill.b === b ? "ring-2 ring-lime ring-offset-2 ring-offset-ink" : ""}`} />
              ))}
            </div>
            <div className="mt-2.5 flex items-center gap-2 text-[13px] text-muted">
              <span>เลือกเอง</span>
              {(["a", "b"] as const).map((k) => (
                <label key={k} className="relative size-9 cursor-pointer overflow-hidden rounded-lg border border-line-2" style={{ background: fill[k] }}>
                  <span className="sr-only">{k === "a" ? "สีบน" : "สีล่าง"}</span>
                  <input type="color" value={fill[k]} onChange={(e) => setFill({ ...fill, [k]: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
              ))}
              <span>บน → ล่าง</span>
            </div>
          </>
        )}
      </fieldset>
      )}
      {[
        { label: "สีเส้นทาง", value: routeColor, set: setRouteColor, on: (src === "me" && mode !== "stats") || (src === "group" && show.route) },
        { label: "สีตัวเลข", value: numColor, set: setNumColor, on: !(src === "me" && mode === "route") },
      ].filter((x) => x.on).map((x) => (
        <fieldset key={x.label}>
          <legend className="mb-2 text-[13px] font-semibold">{x.label}</legend>
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" aria-pressed={x.value === null} onClick={() => x.set(null)} className={`h-10 rounded-full border px-3 text-[13px] ${x.value === null ? "border-lime bg-lime-soft font-semibold text-lime" : "border-line-2 text-muted"}`}>อัตโนมัติ</button>
            {INKS.map((c) => (
              <button key={c} type="button" aria-label={`${x.label} ${c}`} aria-pressed={x.value === c} onClick={() => x.set(c)} style={{ background: c }} className={`size-10 rounded-full border border-line-2 ${x.value === c ? "ring-2 ring-lime ring-offset-2 ring-offset-ink" : ""}`} />
            ))}
            <label className="relative flex size-10 cursor-pointer items-center justify-center rounded-full border border-dashed border-line-2 text-lg text-muted" style={x.value && !INKS.includes(x.value) ? { background: x.value } : undefined}>
              <span aria-hidden="true">{x.value && !INKS.includes(x.value) ? "" : "+"}</span><span className="sr-only">{x.label}เลือกเอง</span>
              <input type="color" value={x.value ?? "#c6f432"} onChange={(e) => x.set(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
            </label>
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        {(src === "group" ? ([["route", "เส้นทาง"], ["pace", "เพซ"], ["caption", "ชื่องาน / กลุ่ม"]] as const) : mode === "route" ? ([["caption", "ชื่อกิจกรรม"]] as const) : ([["pace", "เพซ"], ["caption", "ชื่อกิจกรรม"]] as const)).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={show[k]} onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))} className={`min-h-9 rounded-full border px-3 text-[13px] ${show[k] ? "border-lime bg-lime-soft text-lime" : "border-line-2 text-muted"}`}>{show[k] ? "✓ " : ""}{l}</button>
        ))}
      </div>
      {msg && <p role="status" className="rounded-xl bg-paper px-3.5 py-3 text-sm font-medium text-ink">{msg}</p>}
      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" onClick={save} disabled={!ready} className="min-h-14 rounded-full border border-lime font-display text-[17px] font-semibold text-lime">บันทึกภาพ PNG</button>
        <button type="button" onClick={share} disabled={!ready} className="min-h-14 rounded-full bg-lime font-display text-[17px] font-semibold text-ink">แชร์</button>
      </div>
    </div>
  );
}
