"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { duration, km, pace, thDate } from "@/lib/format";
import type { LngLat } from "@/components/route-map";

type Run = { title: string; startedAt: string; distanceM: number; seconds: number; route: LngLat[] };
type Group = { name: string; members: { name: string; distance_m: number; seconds: number }[] };
type Bg = "clear" | "dark" | "lime";

const THEMES: Record<Bg, { card: string | null; ink: string; hero: string; sub: string; route: string; label: string; note: string }> = {
  clear: { card: null, ink: "#ffffff", hero: "#c6f432", sub: "#e8ece9", route: "#c6f432", label: "โปร่งใส", note: "ลายตารางคือส่วนโปร่งใส วางทับรูปใน Story ได้" },
  dark: { card: "#0b0d0c", ink: "#f4f6f2", hero: "#c6f432", sub: "#a3abA6", route: "#c6f432", label: "การ์ดมืด", note: "พื้นหลังสีเข้มทั้งภาพ" },
  lime: { card: "#c6f432", ink: "#0b0d0c", hero: "#0b0d0c", sub: "#2e3a0a", route: "#0b0d0c", label: "การ์ดเขียว", note: "พื้นหลังสีเขียวมะนาวทั้งภาพ" },
};

const W = 1080, H = 1920;

export function ShareMaker({ run, group, profileUrl }: { run: Run; group: Group | null; profileUrl: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [bg, setBg] = useState<Bg>("clear");
  const [src, setSrc] = useState<"me" | "group">("me");
  const [show, setShow] = useState({ route: true, pace: true, caption: true });
  const [msg, setMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Promise.all([document.fonts.load("italic 800 80px Kanit"), document.fonts.load("600 60px Kanit"), document.fonts.load("500 40px 'IBM Plex Sans Thai'")])
      .catch(() => {}).finally(() => setReady(true));
  }, []);

  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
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
      const lats = run.route.map((p) => p[1]), lngs = run.route.map((p) => p[0]);
      const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
      const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
      const bw = 620, bh = Math.min(560, y - 200);
      const s = Math.min(bw / Math.max((maxLng - minLng) * k, 1e-6), bh / Math.max(maxLat - minLat, 1e-6));
      const ox = x0, oy = y - 40;
      ctx.beginPath();
      run.route.forEach((p, i) => {
        const px = ox + (p[0] - minLng) * k * s;
        const py = oy - (p[1] - minLat) * s;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = t.route;
      ctx.lineWidth = 14;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      if (shadow) { ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = 20; }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }, [bg, src, show, run, group]);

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
    setMsg(`บันทึก ${fileName} แล้ว · 1080×1920 ${bg === "clear" ? "พื้นหลังโปร่งใส" : THEMES[bg].label}`);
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
      <div className={`mx-auto w-[234px] overflow-hidden rounded-2xl border border-line ${bg === "clear" ? "checker" : ""}`}>
        <canvas ref={canvas} width={W} height={H} className="block h-[416px] w-[234px]" role="img" aria-label="ตัวอย่างภาพที่จะบันทึก" />
      </div>
      <p className="text-center text-xs text-muted">{THEMES[bg].note}</p>
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">พื้นหลัง</legend>
        <div className="grid grid-cols-3 gap-2">{(Object.keys(THEMES) as Bg[]).map((k) => <button key={k} type="button" aria-pressed={bg === k} onClick={() => setBg(k)} className={chip(bg === k)}>{THEMES[k].label}</button>)}</div>
      </fieldset>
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
