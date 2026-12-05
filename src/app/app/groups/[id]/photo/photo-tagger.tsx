"use client";
import { CameraIcon } from "@/components/icons";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { decode } from "@/lib/upload-client";
import { friendlyError } from "@/lib/errors";
import { Alert, Avatar } from "@/components/ui";

type Member = { id: string; name: string; avatar: string | null; distanceM: number; seconds: number; finished: boolean };
type Tag = { user_id: string; x: number; y: number };
type Face = { x: number; y: number; r: number };

const W = 1080;
const MAX_H = 1350;
const BAND = 230;
const LIME = "#c6f432", INK = "#0b0d0c", PAPER = "#f4f6f2";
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

// Draws the finished picture: photo, a stat card under each tagged face, and a Wing band with the group totals.
function draw(c: HTMLCanvasElement, img: HTMLImageElement, tags: Tag[], members: Member[], groupName: string, dateTxt: string) {
  const scale = W / img.naturalWidth;
  const ph = Math.min(Math.round(img.naturalHeight * scale), MAX_H);
  c.width = W;
  c.height = ph + BAND;
  const g = c.getContext("2d")!;
  // photo (center-crop when taller than 4:5)
  const srcH = ph / scale, sy = (img.naturalHeight - srcH) / 2;
  g.drawImage(img, 0, sy, img.naturalWidth, srcH, 0, 0, W, ph);
  const toY = (y: number) => ((y * img.naturalHeight - sy) / srcH) * ph;

  for (const t of tags) {
    const m = members.find((x) => x.id === t.user_id);
    if (!m) continue;
    const fx = t.x * W, fy = toY(t.y);
    const line1 = m.name.length > 16 ? m.name.slice(0, 15) + "…" : m.name;
    const line2 = m.finished ? `${kmTxt(m.distanceM)} กม.` : "ไม่ได้บันทึก";
    const line3 = m.finished ? `${timeTxt(m.seconds)} · ${paceTxt(m.distanceM, m.seconds)}/กม.` : "";
    g.font = font(600, 30);
    const w1 = g.measureText(line1).width;
    g.font = font(800, 46, true);
    const w2 = g.measureText(line2).width;
    g.font = font(500, 26);
    const w3 = g.measureText(line3).width;
    const bw = Math.max(w1, w2, w3) + 40, bh = line3 ? 150 : 108;
    const bx = Math.min(Math.max(fx - bw / 2, 16), W - bw - 16);
    let by = fy + 96;
    if (by + bh > ph - 12) by = Math.max(12, fy - 96 - bh);
    // pointer + face ring
    g.strokeStyle = LIME; g.lineWidth = 5;
    g.beginPath(); g.arc(fx, fy, 34, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(fx, by > fy ? fy + 34 : fy - 34); g.lineTo(fx, by > fy ? by : by + bh); g.stroke();
    // card
    g.save();
    g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 18;
    rr(g, bx, by, bw, bh, 22); g.fillStyle = "rgba(11,13,12,.86)"; g.fill();
    g.restore();
    rr(g, bx, by, 8, bh, 4); g.fillStyle = LIME; g.fill();
    g.textAlign = "left";
    g.fillStyle = PAPER; g.font = font(600, 30); g.fillText(line1, bx + 24, by + 40);
    g.fillStyle = m.finished ? LIME : "#8a938e"; g.font = font(800, 46, true); g.fillText(line2, bx + 24, by + 92);
    if (line3) { g.fillStyle = "#c9d1cc"; g.font = font(500, 26); g.fillText(line3, bx + 24, by + 132); }
  }

  // band
  g.fillStyle = INK; g.fillRect(0, ph, W, BAND);
  g.fillStyle = LIME; g.fillRect(0, ph, W, 6);
  const fin = members.filter((m) => m.finished);
  const total = fin.reduce((a, m) => a + m.distanceM, 0);
  g.textAlign = "left";
  g.fillStyle = PAPER; g.font = font(700, 44);
  g.fillText(groupName.length > 26 ? groupName.slice(0, 25) + "…" : groupName, 48, ph + 82);
  g.fillStyle = "#8a938e"; g.font = font(500, 30);
  g.fillText(`${dateTxt} · วิ่งจบ ${fin.length}/${members.length} คน`, 48, ph + 128);
  g.fillStyle = LIME; g.font = font(800, 64, true);
  g.fillText(`${(total / 1000).toFixed(1)}`, 48, ph + 200);
  const tw = g.measureText(`${(total / 1000).toFixed(1)}`).width;
  g.fillStyle = "#c9d1cc"; g.font = font(500, 30); g.fillText("กม. รวมทั้งกลุ่ม", 60 + tw, ph + 198);
  // Wing mark + wordmark
  g.save();
  const s = 0.2;
  g.translate(W - 250, ph + 120);
  g.scale(s, s);
  g.transform(1, 0, Math.tan((-11 * Math.PI) / 180), 1, 0, 0);
  g.translate(-40, -250);
  const p = new Path2D(MARK); p.rect(372, 310, 52, 52);
  g.fillStyle = LIME; g.fill(p);
  g.restore();
  g.fillStyle = PAPER; g.font = font(800, 56, true); g.textAlign = "left";
  g.fillText("Wing", W - 160, ph + 140);
}

type FaceDetectorCtor = new (o?: { fastMode?: boolean; maxDetectedFaces?: number }) => { detect(i: ImageBitmapSource): Promise<{ boundingBox: DOMRectReadOnly }[]> };

export function PhotoTagger({ groupId, groupName, startAt, members, uploadUrl, doneUrl }: { groupId: string; groupName: string; startAt: string; members: Member[]; uploadUrl?: string; doneUrl?: string }) {
  const router = useRouter();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [faces, setFaces] = useState<Face[]>([]);
  const [pick, setPick] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState<null | "load" | "save" | "share">(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"tag" | "preview">("tag");
  const canvas = useRef<HTMLCanvasElement>(null);
  const dateTxt = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit" }).format(new Date(startAt));

  async function choose(f?: File) {
    if (!f) return;
    setBusy("load"); setError(null); setTags([]); setFaces([]); setStep("tag");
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
      // Face boxes where the browser can find them (Chrome on Android/macOS); you can always tap by hand.
      const FD = (window as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
      if (FD) {
        try {
          const found = await new FD({ fastMode: true, maxDetectedFaces: 30 }).detect(im);
          setFaces(found.map((d) => ({ x: (d.boundingBox.x + d.boundingBox.width / 2) / im.naturalWidth, y: (d.boundingBox.y + d.boundingBox.height / 2) / im.naturalHeight, r: d.boundingBox.width / im.naturalWidth / 2 })));
        } catch { /* not available on this device */ }
      }
    } catch {
      setError("อ่านรูปนี้ไม่ได้ ลองเลือกรูป JPG หรือ PNG");
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (step === "preview" && img && canvas.current) {
      document.fonts?.ready.finally(() => canvas.current && draw(canvas.current, img, tags, members, groupName, dateTxt));
    }
  }, [step, img, tags, members, groupName, dateTxt]);

  function tapPhoto(e: React.MouseEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    setPick({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  }
  function assign(userId: string) {
    if (!pick) return;
    setTags((t) => [...t.filter((x) => x.user_id !== userId), { user_id: userId, x: pick.x, y: pick.y }]);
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
      fd.set("tags", JSON.stringify(tags));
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

  return (
    <div className="flex flex-col gap-3 px-5">
      {!img ? (
        <label className="relative flex min-h-56 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-2 bg-ink-2 px-6 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-lime-soft text-lime"><CameraIcon size={30} /></span>
          <span className="font-semibold">{busy === "load" ? "กำลังเปิดรูป…" : "เลือกรูปกลุ่ม"}</span>
          <span className="text-xs text-muted">แล้วแตะที่หน้าแต่ละคนเพื่อบอกว่าเป็นใคร ผลวิ่งของคนนั้นจะขึ้นบนภาพ</span>
          <input type="file" accept="image/*" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 opacity-0" />
        </label>
      ) : step === "tag" ? (
        <>
          <p className="text-sm text-soft">{faces.length ? `เจอใบหน้า ${faces.length} จุด แตะวงเพื่อเลือกว่าเป็นใคร หรือแตะตรงไหนก็ได้บนรูป` : "แตะที่ใบหน้าแต่ละคนบนรูป แล้วเลือกว่าเป็นใคร"}</p>
          <div role="button" tabIndex={0} aria-label="รูปกลุ่ม แตะเพื่อแท็ก" onClick={tapPhoto} onKeyDown={() => {}} className="relative w-full cursor-crosshair select-none overflow-hidden rounded-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.src} alt="รูปกลุ่ม" className="block w-full" draggable={false} />
            {faces.filter((f) => !tags.some((t) => Math.hypot(t.x - f.x, t.y - f.y) < f.r)).map((f, i) => (
              <span key={i} className="pointer-events-none absolute rounded-full border-2 border-dashed border-white/80" style={{ left: `${(f.x - f.r) * 100}%`, top: `${f.y * 100}%`, width: `${f.r * 200}%`, aspectRatio: "1", transform: "translateY(-50%)" }} />
            ))}
            {tags.map((t) => (
              <span key={t.user_id} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%` }}>
                <span className="block size-11 rounded-full border-[3px] border-lime" />
                <span className="absolute left-1/2 top-12 -translate-x-1/2 whitespace-nowrap rounded-full bg-lime px-2 py-0.5 text-[11px] font-semibold text-ink">{name(t.user_id)}</span>
              </span>
            ))}
            {pick && <span className="pointer-events-none absolute size-11 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border-[3px] border-white" style={{ left: `${pick.x * 100}%`, top: `${pick.y * 100}%` }} />}
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => <button key={t.user_id} type="button" onClick={() => setTags((x) => x.filter((z) => z.user_id !== t.user_id))} className="min-h-9 rounded-full border border-lime bg-lime-soft px-3 text-[13px] text-lime">{name(t.user_id)} ✕</button>)}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="relative flex min-h-12 cursor-pointer items-center justify-center rounded-full border border-line-2 text-sm">เปลี่ยนรูป<input type="file" accept="image/*" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 opacity-0" /></label>
            <button type="button" onClick={() => setStep("preview")} disabled={!tags.length} className="min-h-12 rounded-full bg-lime font-semibold text-ink disabled:bg-line disabled:text-muted">ดูภาพพร้อมผลวิ่ง ({tags.length})</button>
          </div>
        </>
      ) : (
        <>
          <canvas ref={canvas} className="w-full rounded-2xl" aria-label="ภาพกลุ่มพร้อมผลวิ่งของแต่ละคน" />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setStep("tag")} className="min-h-12 rounded-full border border-line-2 text-sm">← แก้แท็ก</button>
            <button type="button" onClick={share} disabled={busy !== null} className="min-h-12 rounded-full border border-lime text-sm font-semibold text-lime">{busy === "share" ? "…" : "แชร์ / บันทึกรูป"}</button>
          </div>
          <button type="button" onClick={save} disabled={busy !== null} className="min-h-14 rounded-full bg-lime font-display text-lg font-semibold text-ink disabled:opacity-60">{busy === "save" ? "กำลังบันทึก…" : "บันทึกลงกลุ่ม และแจ้งคนที่ถูกแท็ก"}</button>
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
                <span className="flex-1"><span className="block font-medium">{m.name}</span><span className="text-xs text-muted">{m.finished ? `${kmTxt(m.distanceM)} กม. · ${timeTxt(m.seconds)} · ${paceTxt(m.distanceM, m.seconds)}/กม.` : "ยังไม่ได้บันทึกการวิ่งกลุ่มนี้"}</span></span>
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
