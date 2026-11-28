"use client";
import { ShareQr } from "@/components/share-qr";

export function InviteShare({ code, name, url, svg }: { code: string; name: string; url: string; svg: string }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col items-center gap-1 rounded-2xl bg-paper p-4 text-ink">
        <span className="text-xs text-[#4a5350]">รหัสกลุ่ม</span>
        <span className="font-display text-4xl font-bold tracking-[6px]">{code}</span>
      </div>
      <ShareQr url={url} title={name} text={`ชวนวิ่งกลุ่ม "${name}" กดลิงก์นี้เพื่อเข้าร่วม (รหัส ${code})`} svg={svg} fileName={`group-${code}`} />
    </div>
  );
}
