"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";

export function BannerUpload({ orgId, eventId, url }: { orgId: string; eventId: string; url: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pick(f?: File) {
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      const bmp = await createImageBitmap(f);
      const scale = Math.min(1, 1600 / bmp.width);
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.85));
      const sb = getBrowserClient();
      const path = `${orgId}/${eventId}-${Date.now()}.jpg`;
      const up = await sb.storage.from("event-banners").upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      const { error: e } = await sb.from("events").update({ banner_url: sb.storage.from("event-banners").getPublicUrl(path).data.publicUrl }).eq("id", eventId);
      if (e) throw e;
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
        <span className="text-xs text-slate-muted">แนะนำแนวนอน 16:9 ไม่เกิน 5 MB</span>
        {error && <span role="alert" className="text-xs text-bad">{error}</span>}
      </div>
    </div>
  );
}
