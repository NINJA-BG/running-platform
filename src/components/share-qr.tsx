"use client";
import { useState } from "react";

// QR code + link sharing. `svg` comes from the server (qrcode library), never from user input.
export function ShareQr({ url, title, text, svg, light, fileName = "qr" }: { url: string; title: string; text: string; svg: string; light?: boolean; fileName?: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const btn = light ? "h-11 rounded-lg border border-[#cbd3e1] px-3 text-sm font-medium" : "h-12 rounded-xl border border-line-2 text-sm";

  async function copy() {
    await navigator.clipboard?.writeText(url).catch(() => {});
    setMsg("คัดลอกลิงก์แล้ว");
  }
  async function share() {
    if (navigator.share) {
      await navigator.share({ title, text, url }).catch(() => {});
    } else copy();
  }
  async function savePng() {
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const pad = 40, size = 720, c = document.createElement("canvas");
    c.width = size + pad * 2;
    c.height = size + pad * 2 + 90;
    const g = c.getContext("2d")!;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, pad, pad, size, size);
    g.fillStyle = "#0b0d0c"; g.textAlign = "center";
    g.font = "600 34px Kanit, 'IBM Plex Sans Thai', sans-serif";
    g.fillText(title.length > 36 ? title.slice(0, 35) + "…" : title, c.width / 2, size + pad + 60);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/png"));
    if (!blob) return;
    const file = new File([blob], `${fileName}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title }).catch(() => {});
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setMsg("บันทึกรูป QR แล้ว");
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="mx-auto w-full max-w-[220px] overflow-hidden rounded-2xl bg-white p-2 [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label={`QR code ลิงก์ ${title}`} dangerouslySetInnerHTML={{ __html: svg }} />
      <div className={`flex items-center gap-2 rounded-xl border py-1.5 pl-3.5 pr-1.5 ${light ? "border-line-light bg-bg-light" : "border-line bg-card"}`}>
        <span className={`flex-1 truncate text-sm ${light ? "text-slate-muted" : "text-soft"}`}>{url}</span>
        <button type="button" onClick={copy} className={`h-10 rounded-lg px-3.5 text-sm ${light ? "bg-white" : "bg-line"}`}>คัดลอก</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <a href={`https://line.me/R/share?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer" className={`${btn} flex items-center justify-center`}>LINE</a>
        <button type="button" onClick={share} className={btn}>แชร์ลิงก์</button>
        <button type="button" onClick={savePng} className={btn}>บันทึก QR</button>
      </div>
      {msg && <p role="status" className={`text-center text-xs ${light ? "text-ok" : "text-lime"}`}>{msg}</p>}
    </div>
  );
}
