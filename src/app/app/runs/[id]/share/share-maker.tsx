"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { duration, km, pace, thDate } from "@/lib/format";
import type { LngLat } from "@/components/route-map";

type Run = { title: string; startedAt: string; distanceM: number; seconds: number; route: LngLat[] };
type Group = { name: string; members: { name: string; distance_m: number; seconds: number }[] };
type Bg = "clear" | "dark" | "lime";
type Layout = "sticker" | "card" | "minimal";
type Lang = "en" | "th";

const WING_PATH = "M92 140H152L190 278L224 172H272L306 278L344 140H404L340 362H284L248 248L212 362H156Z";

function hms(total: number, lang: Lang) {
  const s = Math.max(0, Math.round(total));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  if (lang === "th") return h ? `${h} ชม. ${two(m)} นาที` : `${m} นาที ${two(sec)} วิ`;
  return h ? `${h}h ${two(m)}m ${two(sec)}s` : `${m}m ${two(sec)}s`;
}

const THEMES: Record<Bg, { card: string | null; ink: string; hero: string; sub: string; route: string; label: string; note: string }> = {
  clear: { card: null, ink: "#ffffff", hero: "#c6f432", sub: "#e8ece9", route: "#c6f432", label: "โปร่งใส", note: "ลายตารางคือส่วนโปร่งใส วางทับรูปใน Story ได้" },
  dark: { card: "#0b0d0c", ink: "#f4f6f2", hero: "#c6f432", sub: "#a3abA6", route: "#c6f432", label: "การ์ดมืด", note: "พื้นหลังสีเข้มทั้งภาพ" },
  lime: { card: "#c6f432", ink: "#0b0d0c", hero: "#0b0d0c", sub: "#2e3a0a", route: "#0b0d0c", label: "การ์ดเขียว", note: "พื้นหลังสีเขียวมะนาวทั้งภาพ" },
};

const W = 1080, H = 1920;
// "มินิมอล" style: 4:3, near-monochrome, lots of empty space, one muted green accent.
const MW = 1440, MH = 1080;
const MONO = { light: "#DBDFE2", mid: "#C5CACE", black: "#030404", charcoal: "#38423A", green: "#6B987C" };

export function ShareMaker({ run, group, profileUrl }: { run: Run; group: Group | null; profileUrl: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [bg, setBg] = useState<Bg>("clear");
  const [layout, setLayout] = useState<Layout>("sticker");
  const [lang, setLang] = useState<Lang>("en");
  const [src, setSrc] = useState<"me" | "group">("me");
  const [show, setShow] = useState({ route: true, pace: true, caption: false });
  const [msg, setMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const minimal = layout === "minimal" && src === "me";

  useEffect(() => {
    Promise.all([document.fonts.load("italic 800 80px Kanit"), document.fonts.load("600 60px Kanit"), document.fonts.load("500 40px 'IBM Plex Sans Thai'")])
      .catch(() => {}).finally(() => setReady(true));
  }, []);

  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    if (minimal) {
      c.width = MW; c.height = MH;
      drawMinimal(ctx, run, photo, lang, show);
      return;
    }
    if (c.width !== W) { c.width = W; c.height = H; }
    const t = THEMES[bg];
    ctx.clearRect(0, 0, W, H);
    if (t.card) { ctx.fillStyle = t.card; ctx.fillRect(0, 0, W, H); }
    const shadow = bg === "clear";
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

    if (layout === "sticker" && src === "me") {
      // Centered stack like a story sticker: label / big value ×3, route shape, logo.
      const L = lang === "en"
        ? { d: "Distance", p: "Pace", t: "Time", km: "km", pk: "/km" }
        : { d: "ระยะทาง", p: "เพซเฉลี่ย", t: "เวลา", km: "กม.", pk: "/กม." };
      const rows: [string, string][] = [[L.d, `${km(run.distanceM)} ${L.km}`]];
      if (show.pace) rows.push([L.p, `${pace(run.seconds / Math.max(run.distanceM / 1000, 0.001))} ${L.pk}`]);
      rows.push([L.t, hms(run.seconds, lang)]);
      const hasRoute = show.route && run.route.length > 1;
      const ROW = 230, ROUTE = 520, GAP = 70, LOGO = 110, CAP = show.caption ? 70 : 0;
      const total = rows.length * ROW + (hasRoute ? GAP + ROUTE : 0) + GAP + LOGO + CAP;
      let y = Math.max(140, (H - total) / 2);
      const cx = W / 2;
      ctx.textAlign = "center";
      const labelFont = lang === "en" ? "600 46px Kanit, sans-serif" : "600 44px 'IBM Plex Sans Thai', sans-serif";
      for (const [label, value] of rows) {
        text(label, cx, y + 50, labelFont, t.ink);
        text(value, cx, y + 175, "700 128px Kanit, sans-serif", bg === "clear" ? t.ink : t.hero);
        y += ROW;
      }
      if (hasRoute) {
        y += GAP;
        drawRoute(cx, y + ROUTE / 2, 560, ROUTE, 16);
        y += ROUTE;
      }
      y += GAP;
      // Logo: Wing mark + wordmark, centered.
      const markH = 74, markScale = markH / 270, markW = 440 * markScale;
      ctx.font = "italic 800 92px Kanit, sans-serif";
      const wordW = ctx.measureText("Wing").width;
      const gap = 18, lx = cx - (markW + gap + wordW) / 2;
      ctx.save();
      if (shadow) { ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 18; }
      ctx.translate(lx, y + 8);
      ctx.scale(markScale, markScale);
      ctx.translate(-40, -120);
      ctx.translate(30, 8);
      ctx.transform(1, 0, Math.tan((-11 * Math.PI) / 180), 1, 0, 0);
      ctx.translate(6, 0);
      ctx.fillStyle = t.hero;
      const mark = new Path2D(WING_PATH);
      mark.rect(372, 310, 52, 52);
      ctx.fill(mark);
      ctx.restore();
      ctx.textAlign = "left";
      text("Wing", lx + markW + gap, y + 82, "italic 800 92px Kanit, sans-serif", t.ink);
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
        text(String(rank), x0, y, "700 64px Kanit, sans-serif", t.hero);
        text(m.name.length > 16 ? m.name.slice(0, 15) + "…" : m.name, x0 + 80, y, "500 50px 'IBM Plex Sans Thai', sans-serif", t.ink);
        ctx.textAlign = "right";
        text(`${km(m.distance_m, 1)} กม. · ${duration(m.seconds)}`, W - x0, y, "600 48px Kanit, sans-serif", t.ink);
        ctx.textAlign = "left";
        y -= 96;
      });
      const total = group.members.reduce((a, m) => a + m.distance_m, 0);
      text(`วิ่งกลุ่ม ${group.members.length} คน · รวม ${km(total, 1)} กม.`, x0, y, "600 38px 'IBM Plex Sans Thai', sans-serif", t.sub);
      y -= 60;
    } else {
      text("เวลา", x0, y - 60, "600 30px 'IBM Plex Sans Thai', sans-serif", t.sub);
      text(duration(run.seconds), x0, y, "600 84px Kanit, sans-serif", t.ink);
      if (show.pace) {
        text("เพซเฉลี่ย", x0 + 400, y - 60, "600 30px 'IBM Plex Sans Thai', sans-serif", t.sub);
        text(`${pace(run.seconds / Math.max(run.distanceM / 1000, 0.001))} /กม.`, x0 + 400, y, "600 84px Kanit, sans-serif", t.ink);
      }
      y -= 150;
      text(`${km(run.distanceM)}`, x0, y, "italic 800 260px Kanit, sans-serif", t.hero);
      ctx.font = "italic 800 260px Kanit, sans-serif";
      const wNum = ctx.measureText(km(run.distanceM)).width;
      text("กม.", x0 + wNum + 20, y, "600 70px Kanit, sans-serif", t.hero);
      text("ระยะทาง", x0, y - 250, "600 34px 'IBM Plex Sans Thai', sans-serif", t.sub);
      y -= 330;
    }
    if (show.route && run.route.length > 1) {
      const bh = Math.min(560, y - 200);
      drawRoute(x0 + 310, y - 40 - bh / 2, 620, bh, 14);
    }
  }, [bg, src, show, run, group, layout, lang, minimal, photo]);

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
    setMsg(minimal ? `บันทึก ${fileName} แล้ว · 1440×1080 มินิมอล` : `บันทึก ${fileName} แล้ว · 1080×1920 ${bg === "clear" ? "พื้นหลังโปร่งใส" : THEMES[bg].label}`);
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
      <div className={`mx-auto overflow-hidden rounded-2xl border border-line ${minimal ? "w-full max-w-[360px]" : "w-[234px]"} ${bg === "clear" && !minimal ? "checker" : ""}`}>
        <canvas ref={canvas} width={W} height={H} className={minimal ? "block aspect-[4/3] w-full" : "block h-[416px] w-[234px]"} role="img" aria-label="ตัวอย่างภาพที่จะบันทึก" />
      </div>
      <p className="text-center text-xs text-muted">{minimal ? "4:3 โทนเทาเกือบขาวดำ เว้นที่ว่างเยอะ เน้นเส้นทางตรงกลาง" : THEMES[bg].note}</p>
      {src === "me" && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">รูปแบบ</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["sticker", "สติกเกอร์กลางภาพ"], ["card", "ตัวเลขใหญ่ชิดซ้าย"], ["minimal", "มินิมอล 4:3"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={layout === k} onClick={() => setLayout(k)} className={`${chip(layout === k)} ${k === "minimal" ? "col-span-2" : ""}`}>{l}</button>)}
          </div>
        </fieldset>
      )}
      {src === "me" && (layout === "sticker" || layout === "minimal") && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">ภาษาบนภาพ</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["en", "English"], ["th", "ไทย"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={lang === k} onClick={() => setLang(k)} className={chip(lang === k)}>{l}</button>)}
          </div>
        </fieldset>
      )}
      {minimal ? (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">รูปพื้นหลัง (ไม่ใส่ก็ได้)</legend>
          <div className="grid grid-cols-2 gap-2">
            <label className={`${chip(Boolean(photo))} relative flex cursor-pointer items-center justify-center`}>
              {photo ? "เปลี่ยนรูป" : "เลือกรูป"}
              <input type="file" accept="image/*" onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = "";
                if (!f) return;
                const im = new Image(); im.src = URL.createObjectURL(f);
                try { await im.decode(); setPhoto(im); } catch { setMsg("อ่านรูปนี้ไม่ได้"); }
              }} className="absolute inset-0 opacity-0" />
            </label>
            <button type="button" disabled={!photo} onClick={() => setPhoto(null)} className={chip(false)}>พื้นเรียบ</button>
          </div>
          <p className="mt-1.5 text-xs text-muted">รูปจะถูกปรับเป็นโทนเทาเกือบขาวดำ คอนทราสต์สูง ให้เข้ากับสไตล์</p>
        </fieldset>
      ) : (
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">พื้นหลัง</legend>
        <div className="grid grid-cols-3 gap-2">{(Object.keys(THEMES) as Bg[]).map((k) => <button key={k} type="button" aria-pressed={bg === k} onClick={() => setBg(k)} className={chip(bg === k)}>{THEMES[k].label}</button>)}</div>
      </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        {([["route", "เส้นทาง"], ["pace", "เพซ"], ["caption", "ชื่องาน / กลุ่ม"]] as const).map(([k, l]) => (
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

// Minimal 4:3 card: plain light gray (or a desaturated photo), the route centered with lots of space
// around it, three quiet numbers underneath, and a tiny wordmark.
function drawMinimal(ctx: CanvasRenderingContext2D, run: Run, photo: HTMLImageElement | null, lang: Lang, show: { route: boolean; pace: boolean; caption: boolean }) {
  const onPhoto = Boolean(photo);
  ctx.save();
  if (photo) {
    const k = Math.max(MW / photo.naturalWidth, MH / photo.naturalHeight);
    const w = photo.naturalWidth * k, h = photo.naturalHeight * k;
    ctx.filter = "grayscale(0.9) contrast(1.22) brightness(1.03)";
    ctx.drawImage(photo, (MW - w) / 2, (MH - h) / 2, w, h);
    ctx.filter = "none";
    // soft green-gray wash keeps it near-monochrome with the palette
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = MONO.green; ctx.globalAlpha = 0.35; ctx.fillRect(0, 0, MW, MH);
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    const g = ctx.createLinearGradient(0, MH * 0.55, 0, MH);
    g.addColorStop(0, "rgba(3,4,4,0)"); g.addColorStop(1, "rgba(3,4,4,.62)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, MW, MH);
  } else {
    ctx.fillStyle = MONO.light; ctx.fillRect(0, 0, MW, MH);
    const g = ctx.createRadialGradient(MW / 2, MH * 0.42, 80, MW / 2, MH * 0.5, MW * 0.75);
    g.addColorStop(0, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(56,66,58,.10)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, MW, MH);
  }
  ctx.restore();

  const ink = onPhoto ? MONO.light : MONO.black;
  const quiet = onPhoto ? MONO.mid : MONO.charcoal;
  const f = (w: number, px: number) => `${w} ${px}px Kanit, 'IBM Plex Sans Thai', sans-serif`;

  // top corners: wordmark + date
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = quiet; ctx.font = f(600, 26); ctx.textAlign = "left";
  ctx.save(); ctx.translate(72, 92); ctx.fillText("W I N G", 0, 0); ctx.restore();
  ctx.textAlign = "right"; ctx.font = f(400, 26);
  const date = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric" }).format(new Date(run.startedAt));
  ctx.fillText(date.toUpperCase(), MW - 72, 92);

  // route, centered, about 40% of the height
  if (show.route && run.route.length > 1) {
    const lats = run.route.map((p) => p[1]), lngs = run.route.map((p) => p[0]);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
    const rw = Math.max((maxLng - minLng) * k, 1e-6), rh = Math.max(maxLat - minLat, 1e-6);
    const bw = 560, bh = 430, cx = MW / 2, cy = 430;
    const sc = Math.min(bw / rw, bh / rh);
    const ox = cx - (rw * sc) / 2, oy = cy + (rh * sc) / 2;
    const P = (p: LngLat) => [ox + (p[0] - minLng) * k * sc, oy - (p[1] - minLat) * sc] as const;
    ctx.beginPath();
    run.route.forEach((p, i) => { const [x, y] = P(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.strokeStyle = onPhoto ? MONO.light : MONO.charcoal;
    ctx.lineWidth = 9; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke();
    const [sx, sy] = P(run.route[0]), [ex, ey] = P(run.route[run.route.length - 1]);
    ctx.fillStyle = MONO.green; ctx.beginPath(); ctx.arc(sx, sy, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(ex, ey, 9, 0, Math.PI * 2); ctx.fill();
  }

  // three numbers, centered, with thin dividers
  const L = lang === "en" ? { d: "DISTANCE", t: "TIME", p: "PACE", km: "km", pk: "/km" } : { d: "ระยะทาง", t: "เวลา", p: "เพซ", km: "กม.", pk: "/กม." };
  const cols: [string, string, string][] = [[L.d, (run.distanceM / 1000).toFixed(2), L.km], [L.t, duration(run.seconds), ""]];
  if (show.pace) cols.push([L.p, pace(run.seconds / Math.max(run.distanceM / 1000, 0.001)), L.pk]);
  const colW = 300, x0 = MW / 2 - (colW * cols.length) / 2, yTop = 800;
  cols.forEach(([label, value, unit], i) => {
    const cx = x0 + colW * i + colW / 2;
    if (i) { ctx.fillStyle = onPhoto ? "rgba(219,223,226,.35)" : MONO.mid; ctx.fillRect(x0 + colW * i, yTop - 10, 2, 120); }
    ctx.textAlign = "center";
    ctx.fillStyle = quiet; ctx.font = f(500, 22); ctx.fillText(label, cx, yTop + 14);
    ctx.font = f(300, 64);
    const vw = ctx.measureText(value).width;
    ctx.font = f(500, 22);
    const uw = unit ? ctx.measureText(unit).width + 8 : 0;
    const left = cx - (vw + uw) / 2;
    ctx.textAlign = "left";
    ctx.fillStyle = ink; ctx.font = f(300, 64); ctx.fillText(value, left, yTop + 86);
    if (unit) { ctx.fillStyle = MONO.green; ctx.font = f(500, 22); ctx.fillText(unit, left + vw + 8, yTop + 86); }
  });
  if (show.caption) {
    ctx.textAlign = "center"; ctx.fillStyle = quiet; ctx.font = f(400, 24);
    const cap = run.title.length > 48 ? run.title.slice(0, 47) + "…" : run.title;
    ctx.fillText(cap, MW / 2, MH - 64);
  }
  ctx.textAlign = "left";
}
