"use client";
import { CameraIcon } from "@/components/icons";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { decode } from "@/lib/upload-client";
import { friendlyError } from "@/lib/errors";
import { Alert, Avatar } from "@/components/ui";
import { drawBadge, initialOf } from "@/lib/share-templates";

type Member = { id: string; name: string; avatar: string | null; distanceM: number; seconds: number; finished: boolean };
/** x,y: the face (where you tapped); lx,ly: where its stat label sits. All 0..1 of the photo. */
type Tag = { user_id: string; x: number; y: number; lx: number; ly: number };
type Layout = "band" | "board" | "overlay" | "clean";
type LabelStyle = "dark" | "lime" | "text";
type Opts = { layout: Layout; label: LabelStyle; name: boolean; time: boolean };
type Box = { user_id: string; x: number; y: number; w: number; h: number };

const W = 1080;
const MAX_H = 1350;
const LIME = "#c6f432", INK = "#0b0d0c", PAPER = "#f4f6f2", MUTED = "#8a938e";
const MARK = "M92 140H152L190 278L224 172H272L306 278L344 140H404L340 362H284L248 248L212 362H156Z";

const kmTxt = (m: number) => (m / 1000).toFixed(2);
const timeTxt = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(x)}` : `${m}:${two(x)}`;
};
const paceTxt = (m: number, s: number) => {
  if (m < 50) return "--:--";
  const p = s / (m / 1000);
  return `${Math.floor(p / 60)}:${String(Math.round(p % 60)).padStart(2, "0")}`;
};
const font = (w: number, px: number, italic = false) => `${italic ? "italic " : ""}${w} ${px}px Kanit, 'IBM Plex Sans Thai', sans-serif`;

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
function logo(g: CanvasRenderingContext2D, x: number, y: number, size: number, ink = PAPER) {
  g.save();
  g.translate(x, y - size * 0.82);
  g.scale(size / 270, size / 270);
  g.translate(-10, -112);
  g.transform(1, 0, Math.tan((-11 * Math.PI) / 180), 1, 0, 0);
  const p = new Path2D(MARK); p.rect(372, 310, 52, 52);
  g.fillStyle = LIME; g.fill(p);
  g.restore();
  g.fillStyle = ink; g.font = font(800, size, true); g.textAlign = "left";
  g.fillText("Wing", x + (440 * size) / 270 + size * 0.2, y);
}

/** Photo geometry: the photo is centre-cropped to at most 4:5. */
function geom(img: HTMLImageElement) {
  const scale = W / img.naturalWidth;
  const ph = Math.min(Math.round(img.naturalHeight * scale), MAX_H);
  const srcH = ph / scale, sy = (img.naturalHeight - srcH) / 2;
  return { ph, srcH, sy, toY: (y: number) => ((y * img.naturalHeight - sy) / srcH) * ph, fromY: (py: number) => ((py / ph) * srcH + sy) / img.naturalHeight };
}

/** The crew's logo in a rounded square (its first letter while loading or with none). */
function square(g: CanvasRenderingContext2D, im: HTMLImageElement | null, name: string, x: number, y: number, size: number) {
  g.save();
  g.beginPath(); g.roundRect(x, y, size, size, size * 0.26); g.fillStyle = LIME; g.fill();
  if (im) {
    g.clip();
    const k = Math.max(size / im.naturalWidth, size / im.naturalHeight);
    g.drawImage(im, x + (size - im.naturalWidth * k) / 2, y + (size - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k);
  } else {
    g.fillStyle = INK; g.font = font(800, size * 0.5); g.textAlign = "center"; g.fillText(initialOf(name), x + size / 2, y + size * 0.68);
  }
  g.restore();
  g.textAlign = "left";
}

// Draws the picture: photo, each tagged person's distance and pace where its label was dragged, and the chosen layout.
function draw(c: HTMLCanvasElement, img: HTMLImageElement, tags: Tag[], members: Member[], o: Opts, groupName: string, dateTxt: string, logoImg: HTMLImageElement | null, hasLogo: boolean): Box[] {
  const { ph, srcH, sy, toY } = geom(img);
  const fin = members.filter((m) => m.finished).sort((a, b) => b.distanceM - a.distanceM);
  const rows = Math.min(fin.length, 10);
  const extra = o.layout === "band" ? 230 : o.layout === "board" ? 150 + Math.max(rows, 1) * 76 + 40 : 0;
  c.width = W;
  c.height = ph + extra;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, sy, img.naturalWidth, srcH, 0, 0, W, ph);
  const total = fin.reduce((a, m) => a + m.distanceM, 0);

  if (o.layout === "overlay") {
    const gr = g.createLinearGradient(0, ph - 360, 0, ph);
    gr.addColorStop(0, "rgba(5,7,6,0)"); gr.addColorStop(1, "rgba(5,7,6,.88)");
    g.fillStyle = gr; g.fillRect(0, ph - 360, W, 360);
  }

  const boxes: Box[] = [];
  for (const t of tags) {
    const m = members.find((x) => x.id === t.user_id);
    if (!m) continue;
    const lines: { t: string; f: string; c: string }[] = [];
    const big = o.label === "lime" ? INK : LIME, small = o.label === "lime" ? INK : PAPER;
    if (o.name) lines.push({ t: m.name.length > 16 ? m.name.slice(0, 15) + "…" : m.name, f: font(600, 28), c: o.label === "lime" ? "rgba(11,13,12,.75)" : "#d7ddd9" });
    lines.push(m.finished ? { t: `${kmTxt(m.distanceM)} กม.`, f: font(800, 50, true), c: big } : { t: "ไม่ได้บันทึก", f: font(700, 34), c: o.label === "lime" ? INK : o.label === "text" ? PAPER : MUTED });
    if (m.finished) lines.push({ t: `เพซ ${paceTxt(m.distanceM, m.seconds)}${o.time ? ` · ${timeTxt(m.seconds)}` : ""}`, f: font(600, 30), c: small });
    const hs = lines.map((l) => (l.f.includes("50px") ? 56 : l.f.includes("34px") ? 42 : 36));
    let w = 0;
    for (const l of lines) { g.font = l.f; w = Math.max(w, g.measureText(l.t).width); }
    const pad = o.label === "text" ? 6 : 22;
    const bw = w + pad * 2, bh = hs.reduce((a, b) => a + b, 0) + pad * 2 - 6;
    const cx = t.lx * W, cy = toY(t.ly);
    const bx = Math.min(Math.max(cx - bw / 2, 8), W - bw - 8), by = Math.min(Math.max(cy - bh / 2, 8), ph - bh - 8);
    if (o.label !== "text") {
      g.save(); g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 16;
      rr(g, bx, by, bw, bh, 20); g.fillStyle = o.label === "lime" ? LIME : "rgba(11,13,12,.82)"; g.fill();
      g.restore();
    }
    g.textAlign = "left";
    let y = by + pad - 6;
    lines.forEach((l, i) => {
      y += hs[i];
      g.save();
      if (o.label === "text") { g.shadowColor = "rgba(0,0,0,.85)"; g.shadowBlur = 14; g.shadowOffsetY = 2; }
      g.font = l.f; g.fillStyle = o.label === "text" && i === lines.length - 1 && m.finished ? PAPER : l.c;
      g.fillText(l.t, bx + pad, y - 10);
      g.restore();
    });
    boxes.push({ user_id: t.user_id, x: bx, y: by, w: bw, h: bh });
  }

  const name = groupName.length > 26 ? groupName.slice(0, 25) + "…" : groupName;
  g.textAlign = "left";
  if (o.layout === "band") {
    g.fillStyle = INK; g.fillRect(0, ph, W, 230);
    g.fillStyle = LIME; g.fillRect(0, ph, W, 6);
    const lx = hasLogo ? 48 + 120 : 48;
    if (hasLogo) square(g, logoImg, groupName, 48, ph + 36, 104);
    g.fillStyle = PAPER; g.font = font(700, 44); g.fillText(name, lx, ph + 82);
    g.fillStyle = MUTED; g.font = font(500, 30); g.fillText(`${dateTxt} · วิ่งจบ ${fin.length}/${members.length} คน`, lx, ph + 128);
    g.fillStyle = LIME; g.font = font(800, 64, true); g.fillText(`${(total / 1000).toFixed(1)}`, 48, ph + 200);
    const tw = g.measureText(`${(total / 1000).toFixed(1)}`).width;
    g.fillStyle = "#c9d1cc"; g.font = font(500, 30); g.fillText("กม. รวมทั้งกลุ่ม", 60 + tw, ph + 198);
    logo(g, W - 300, ph + 140, 56);
  } else if (o.layout === "board") {
    g.fillStyle = INK; g.fillRect(0, ph, W, extra);
    g.fillStyle = LIME; g.fillRect(0, ph, W, 6);
    const lx = hasLogo ? 48 + 104 : 48;
    if (hasLogo) square(g, logoImg, groupName, 48, ph + 34, 88);
    g.fillStyle = PAPER; g.font = font(700, 44); g.fillText(name, lx, ph + 76);
    g.fillStyle = MUTED; g.font = font(500, 28); g.fillText(`${dateTxt} · รวม ${(total / 1000).toFixed(1)} กม. · ${fin.length} คน`, lx, ph + 120);
    logo(g, W - 250, ph + 84, 44);
    fin.slice(0, 10).forEach((m, i) => {
      const y = ph + 150 + i * 76;
      if (i % 2 === 0) { g.fillStyle = "rgba(255,255,255,.04)"; g.fillRect(24, y, W - 48, 76); }
      g.fillStyle = i < 3 ? LIME : MUTED; g.font = font(800, 36, true); g.textAlign = "left"; g.fillText(String(i + 1), 48, y + 52);
      g.fillStyle = PAPER; g.font = font(600, 34); g.fillText(m.name.length > 18 ? m.name.slice(0, 17) + "…" : m.name, 110, y + 50);
      g.textAlign = "right";
      g.fillStyle = "#c9d1cc"; g.font = font(500, 30); g.fillText(`${paceTxt(m.distanceM, m.seconds)} /กม.`, W - 260, y + 50);
      g.fillStyle = LIME; g.font = font(800, 36, true); g.fillText(`${kmTxt(m.distanceM)} กม.`, W - 48, y + 50);
    });
    if (!fin.length) { g.textAlign = "left"; g.fillStyle = MUTED; g.font = font(500, 30); g.fillText("ยังไม่มีใครบันทึกผลวิ่ง", 48, ph + 200); }
  } else if (o.layout === "overlay") {
    g.fillStyle = PAPER; g.font = font(700, 42); g.fillText(name, 48, ph - 150);
    g.fillStyle = "#c9d1cc"; g.font = font(500, 28); g.fillText(`${dateTxt} · ${fin.length} คน`, 48, ph - 108);
    g.fillStyle = LIME; g.font = font(800, 72, true); g.fillText(`${(total / 1000).toFixed(1)}`, 48, ph - 30);
    const tw = g.measureText(`${(total / 1000).toFixed(1)}`).width;
    g.fillStyle = PAPER; g.font = font(500, 30); g.fillText("กม. รวม", 62 + tw, ph - 34);
    logo(g, W - 260, ph - 40, 48);
  } else {
    g.save(); g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 12; logo(g, W - 210, ph - 30, 38); g.restore();
  }
  if (hasLogo && (o.layout === "overlay" || o.layout === "clean")) drawBadge(g, { name: groupName, img: logoImg }, true, PAPER, 36, 36, 84);
  return boxes;
}

const LAYOUTS: [Layout, string][] = [["band", "แถบสรุปล่าง"], ["board", "ตารางอันดับ"], ["overlay", "ซ้อนบนรูป"], ["clean", "รูปอย่างเดียว"]];
const LABELS: [LabelStyle, string][] = [["dark", "ป้ายเข้ม"], ["lime", "ป้ายเขียว"], ["text", "ตัวหนังสือ"]];


export function PhotoTagger({ groupId, groupName, startAt, members, uploadUrl, doneUrl, logoUrl }: { groupId: string; groupName: string; startAt: string; members: Member[]; uploadUrl?: string; doneUrl?: string; logoUrl?: string | null }) {
  const router = useRouter();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [opts, setOpts] = useState<Opts>({ layout: "band", label: "dark", name: true, time: false });
  const [pick, setPick] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState<null | "load" | "save" | "share">(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const boxes = useRef<Box[]>([]);
  const drag = useRef<{ id: string | null; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const dateTxt = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit" }).format(new Date(startAt));

  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [showLogo, setShowLogo] = useState(true);
  useEffect(() => { document.fonts?.ready.finally(() => setReady(true)); }, []);
  useEffect(() => {
    if (!logoUrl) return;
    const im = new Image();
    im.onload = () => setLogo(im);
    im.src = logoUrl;
  }, [logoUrl]);
  const hasLogo = Boolean(logoUrl) && showLogo;
  useEffect(() => {
    if (img && canvas.current && ready) boxes.current = draw(canvas.current, img, tags, members, opts, groupName, dateTxt, logo, hasLogo);
  }, [img, tags, members, opts, groupName, dateTxt, ready, logo, hasLogo]);

  async function choose(f?: File) {
    if (!f) return;
    setBusy("load"); setError(null); setTags([]);
    try {
      const d = await decode(f);
      // Keep at most 2000 px on the long side.
      const k = Math.min(1, 2000 / Math.max(d.w, d.h));
      const c = document.createElement("canvas");
      c.width = Math.round(d.w * k); c.height = Math.round(d.h * k);
      c.getContext("2d")!.drawImage(d.img, 0, 0, c.width, c.height);
      const im = new Image();
      im.src = c.toDataURL("image/jpeg", 0.92);
      await im.decode();
      setImg(im);
    } catch {
      setError("อ่านรูปนี้ไม่ได้ ลองเลือกรูป JPG หรือ PNG");
    } finally {
      setBusy(null);
    }
  }

  // Canvas pixel under the pointer.
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width, y: ((e.clientY - r.top) / r.height) * e.currentTarget.height };
  };
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!img) return;
    const p = at(e);
    const hit = [...boxes.current].reverse().find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    const t = hit && tags.find((x) => x.user_id === hit.user_id);
    drag.current = { id: hit?.user_id ?? null, sx: p.x, sy: p.y, ox: t?.lx ?? 0, oy: t?.ly ?? 0, moved: false };
    if (hit) e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d?.id || !img) return;
    const p = at(e);
    if (Math.hypot(p.x - d.sx, p.y - d.sy) > 8) d.moved = true;
    if (!d.moved) return;
    const { ph, fromY } = geom(img);
    const lx = Math.min(1, Math.max(0, d.ox + (p.x - d.sx) / W));
    const ly = Math.min(1, Math.max(0, fromY(Math.min(ph, Math.max(0, geom(img).toY(d.oy) + (p.y - d.sy))))));
    setTags((ts) => ts.map((t) => (t.user_id === d.id ? { ...t, lx, ly } : t)));
  }
  function up(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    drag.current = null;
    if (!d || !img || d.moved || d.id) return;
    // A tap on the photo (not on a label): who is this?
    const p = at(e);
    const { ph, fromY } = geom(img);
    if (p.y > ph) return;
    setPick({ x: p.x / W, y: fromY(p.y) });
  }
  function assign(userId: string) {
    if (!pick || !img) return;
    const { ph, toY, fromY } = geom(img);
    // The label starts just under the face, or above it near the bottom of the photo.
    const below = toY(pick.y) + 120 < ph - 60;
    const ly = fromY(Math.min(ph - 40, Math.max(40, toY(pick.y) + (below ? 130 : -130))));
    setTags((t) => [...t.filter((x) => x.user_id !== userId), { user_id: userId, x: pick.x, y: pick.y, lx: pick.x, ly }]);
    setPick(null);
  }

  // Under ~850 KB so it fits the image store.
  async function blob(): Promise<Blob | null> {
    if (!canvas.current) return null;
    let out: Blob | null = null;
    for (const q of [0.88, 0.8, 0.7, 0.6, 0.5]) {
      out = await new Promise((r) => canvas.current!.toBlob(r, "image/jpeg", q));
      if (out && out.size < 850_000) break;
    }
    return out;
  }
  async function save() {
    setBusy("save"); setError(null);
    try {
      const b = await blob();
      if (!b) throw new Error("BAD_FILE");
      const fd = new FormData();
      fd.set("image", new File([b], "group.jpg", { type: "image/jpeg" }));
      fd.set("tags", JSON.stringify(tags.map(({ user_id, x, y }) => ({ user_id, x, y }))));
      const res = await fetch(uploadUrl ?? `/api/groups/${groupId}/photos`, { method: "POST", body: fd });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok || j.error) throw new Error(j.error ?? "SERVER_ERROR");
      router.push(doneUrl ?? `/app/groups/${groupId}?photo=1#photos`);
    } catch (e) {
      setError(friendlyError((e as Error).message));
      setBusy(null);
    }
  }
  async function share() {
    setBusy("share");
    try {
      const b = await blob();
      if (!b) return;
      const file = new File([b], `wing-group-${groupId.slice(0, 6)}.jpg`, { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: groupName }).catch(() => {});
      else { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = file.name; a.click(); }
    } finally { setBusy(null); }
  }

  const tagged = new Set(tags.map((t) => t.user_id));
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "";
  const chip = (on: boolean) => `min-h-10 rounded-xl border-[1.5px] px-2 text-[13px] font-semibold ${on ? "border-lime bg-lime-soft text-lime" : "border-line-2"}`;

  return (
    <div className="flex flex-col gap-3 px-5">
      {!img ? (
        <label className="relative flex min-h-56 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-2 bg-ink-2 px-6 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-lime-soft text-lime"><CameraIcon size={30} /></span>
          <span className="font-semibold">{busy === "load" ? "กำลังเปิดรูป…" : "เลือกรูปกลุ่ม"}</span>
          <span className="text-xs text-muted">แตะที่คนในรูปแล้วเลือกว่าเป็นใคร ระยะและเพซของคนนั้นจะขึ้นบนภาพ ลากป้ายไปวางตรงไหนก็ได้</span>
          <input type="file" accept="image/*" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 opacity-0" />
        </label>
      ) : (
        <>
          <p className="text-sm text-soft">{tags.length ? "แตะคนอื่นเพื่อเพิ่ม · ลากป้ายเพื่อย้ายตำแหน่ง" : "แตะที่คนในรูป แล้วเลือกว่าเป็นใคร"}</p>
          <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}
            className="w-full cursor-crosshair touch-none select-none rounded-2xl" role="img" aria-label="ภาพกลุ่ม แตะเพื่อแท็ก ลากป้ายเพื่อย้าย" />
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => <button key={t.user_id} type="button" onClick={() => setTags((x) => x.filter((z) => z.user_id !== t.user_id))} className="min-h-9 rounded-full border border-lime bg-lime-soft px-3 text-[13px] text-lime">{name(t.user_id)} ✕</button>)}
            </div>
          )}
          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold">รูปแบบภาพรวมแก๊ง</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{LAYOUTS.map(([k, l]) => <button key={k} type="button" aria-pressed={opts.layout === k} onClick={() => setOpts((o) => ({ ...o, layout: k }))} className={chip(opts.layout === k)}>{l}</button>)}</div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold">ป้ายผลวิ่ง</legend>
            <div className="grid grid-cols-3 gap-2">{LABELS.map(([k, l]) => <button key={k} type="button" aria-pressed={opts.label === k} onClick={() => setOpts((o) => ({ ...o, label: k }))} className={chip(opts.label === k)}>{l}</button>)}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {([["name", "ชื่อ"], ["time", "เวลา"]] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={opts[k]} onClick={() => setOpts((o) => ({ ...o, [k]: !o[k] }))} className={`min-h-9 rounded-full border px-3 text-[13px] ${opts[k] ? "border-lime bg-lime-soft text-lime" : "border-line-2 text-muted"}`}>{opts[k] ? "✓ " : ""}{l}</button>
              ))}
              {logoUrl && <button type="button" aria-pressed={showLogo} onClick={() => setShowLogo((v) => !v)} className={`min-h-9 rounded-full border px-3 text-[13px] ${showLogo ? "border-lime bg-lime-soft text-lime" : "border-line-2 text-muted"}`}>{showLogo ? "✓ " : ""}โลโก้แก๊ง</button>}
              <span className="self-center text-xs text-muted">ระยะและเพซขึ้นเสมอ</span>
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
            <label className="relative flex min-h-12 cursor-pointer items-center justify-center rounded-full border border-line-2 text-sm">เปลี่ยนรูป<input type="file" accept="image/*" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 opacity-0" /></label>
            <button type="button" onClick={share} disabled={busy !== null || !tags.length} className="min-h-12 rounded-full border border-lime text-sm font-semibold text-lime disabled:opacity-50">{busy === "share" ? "…" : "แชร์ / บันทึกรูป"}</button>
          </div>
          <button type="button" onClick={save} disabled={busy !== null || !tags.length} className="min-h-14 rounded-full bg-lime font-display text-lg font-semibold text-ink disabled:opacity-60">{busy === "save" ? "กำลังบันทึก…" : `บันทึกลงแก๊ง และแจ้งคนที่ถูกแท็ก (${tags.length})`}</button>
        </>
      )}
      {error && <Alert tone="bad">{error}</Alert>}

      {pick && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60" onClick={() => setPick(null)}>
          <div role="dialog" aria-label="เลือกว่าเป็นใคร" onClick={(e) => e.stopPropagation()} className="mx-auto flex max-h-[70dvh] w-full max-w-xl flex-col gap-2 overflow-y-auto rounded-t-3xl bg-ink-2 p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
            <h2 className="px-1 font-semibold">คนนี้คือใคร</h2>
            {members.map((m) => (
              <button key={m.id} type="button" onClick={() => assign(m.id)} className={`flex min-h-14 items-center gap-3 rounded-2xl border px-3 text-left ${tagged.has(m.id) ? "border-line opacity-60" : "border-line bg-card"}`}>
                <Avatar url={m.avatar} name={m.name} size={36} />
                <span className="flex-1"><span className="block font-medium">{m.name}</span><span className="text-xs text-muted">{m.finished ? `${kmTxt(m.distanceM)} กม. · เพซ ${paceTxt(m.distanceM, m.seconds)} · ${timeTxt(m.seconds)}` : "ยังไม่ได้บันทึกการวิ่ง"}</span></span>
                {tagged.has(m.id) && <span className="text-xs text-muted">ย้ายมาที่นี่</span>}
              </button>
            ))}
            <button type="button" onClick={() => setPick(null)} className="min-h-11 text-sm text-muted">ยกเลิก</button>
          </div>
        </div>
      )}
    </div>
  );
}
