"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { uploadImage } from "@/lib/upload-client";
import { friendlyError } from "@/lib/errors";

export function BannerUpload({ eventId, url }: { eventId: string; url: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pick(f?: File) {
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      await uploadImage("banner", f, eventId, 1600);
      router.refresh();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-line-light bg-white p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="แบนเนอร์กิจกรรม" className="h-20 w-36 rounded-lg object-cover" /> : <div className="flex h-20 w-36 items-center justify-center rounded-lg bg-bg-light text-xs text-slate-muted">ยังไม่มีแบนเนอร์</div>}
      <div className="flex flex-col gap-1">
        <label className="relative w-fit cursor-pointer rounded-lg border border-[#cbd3e1] px-3.5 py-2 text-sm">{busy ? "กำลังอัปโหลด…" : url ? "เปลี่ยนแบนเนอร์" : "อัปโหลดแบนเนอร์"}
          <input type="file" accept="image/*" disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 opacity-0" />
        </label>
        <span className="text-xs text-slate-muted">แนะนำแนวนอน 16:9 ระบบย่อรูปให้อัตโนมัติ</span>
        {error && <span role="alert" className="text-xs text-bad">{error}</span>}
      </div>
    </div>
  );
}
