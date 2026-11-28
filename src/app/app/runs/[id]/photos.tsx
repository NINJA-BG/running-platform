"use client";
import { useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";

type Photo = { id: string; path: string; url: string };

async function shrink(file: File, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.85));
}

export function Photos({ sessionId, userId, initial }: { sessionId: string; userId: string; initial: Photo[] }) {
  const supabase = getBrowserClient();
  const [photos, setPhotos] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(files: FileList | null) {
    if (!files) return;
    setBusy(true);
    setError(null);
    try {
      for (const f of Array.from(files).slice(0, 4 - photos.length)) {
        const blob = await shrink(f);
        const path = `${userId}/${sessionId}/${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage.from("run-photos").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw up.error;
        const { data, error: e } = await supabase.from("run_photos").insert({ session_id: sessionId, user_id: userId, path }).select("id").single();
        if (e) { await supabase.storage.from("run-photos").remove([path]); throw e; }
        setPhotos((p) => [...p, { id: data.id, path, url: supabase.storage.from("run-photos").getPublicUrl(path).data.publicUrl }]);
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: Photo) {
    const { error: e } = await supabase.from("run_photos").delete().eq("id", p.id);
    if (e) { setError(friendlyError(e)); return; }
    await supabase.storage.from("run-photos").remove([p.path]);
    setPhotos((x) => x.filter((y) => y.id !== p.id));
  }

  return (
    <section className="flex flex-col gap-2.5 rounded-2xl border border-line bg-card p-4">
      <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">รูปจากการวิ่งนี้</h2><span className="text-xs text-muted">{photos.length} / 4 รูป</span></div>
      <div className="grid grid-cols-4 gap-2">
        {photos.map((p, i) => (
          <div key={p.id} className="relative aspect-square overflow-hidden rounded-xl bg-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={`รูปที่แนบ ${i + 1}`} className="size-full object-cover" />
            <button type="button" aria-label={`ลบรูปที่ ${i + 1}`} onClick={() => remove(p)} className="absolute right-1 top-1 size-6 rounded-full bg-ink/80 text-sm">×</button>
          </div>
        ))}
        {photos.length < 4 && (
          <label className="relative flex aspect-square cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-[1.5px] border-dashed border-line-2 text-[11px] text-lime">
            {busy ? "กำลังอัปโหลด…" : "+ เพิ่มรูป"}
            <input type="file" accept="image/*" multiple disabled={busy} onChange={(e) => { add(e.target.files); e.target.value = ""; }} className="absolute inset-0 opacity-0" />
          </label>
        )}
      </div>
      {error && <p role="alert" className="text-[13px] text-bad-dark">{error}</p>}
      <p className="text-xs text-muted">รูปจะแสดงในหน้าเว็บของคุณและภาพแชร์ ลบได้ทุกเมื่อ</p>
    </section>
  );
}
