"use client";
import { useState } from "react";

export function InviteShare({ code, name }: { code: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? `/g/${code}` : `${location.origin}/g/${code}`;
  const text = `ชวนวิ่งกลุ่ม "${name}" กดลิงก์นี้เพื่อเข้าร่วม (รหัส ${code})`;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col items-center gap-1 rounded-2xl bg-paper p-4 text-ink">
        <span className="text-xs text-[#4a5350]">รหัสกลุ่ม</span>
        <span className="font-display text-4xl font-bold tracking-[6px]">{code}</span>
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-card py-1.5 pl-3.5 pr-1.5">
        <span className="flex-1 truncate text-sm text-soft">{url}</span>
        <button type="button" onClick={async () => { await navigator.clipboard?.writeText(url).catch(() => {}); setCopied(true); }} className="h-10 rounded-lg bg-line px-3.5 text-sm">{copied ? "คัดลอกแล้ว" : "คัดลอก"}</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <a href={`https://line.me/R/share?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer" className="flex h-12 items-center justify-center rounded-xl border border-line-2 text-sm">ส่งทาง LINE</a>
        <button type="button" onClick={() => navigator.share ? navigator.share({ title: name, text, url }).catch(() => {}) : navigator.clipboard?.writeText(`${text} ${url}`)} className="h-12 rounded-xl border border-line-2 text-sm">แชร์ทางอื่น</button>
      </div>
    </div>
  );
}
