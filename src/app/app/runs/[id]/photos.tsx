"use client";
import { useState } from "react";
import { deleteUpload, uploadImage } from "@/lib/upload-client";
import { friendlyError } from "@/lib/errors";

type Photo = { id: string; path: string; url: string };

export function Photos({ sessionId, initial }: { sessionId: string; initial: Photo[] }) {
  const [photos, setPhotos] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(files: FileList | null) {
    if (!files) return;
    setBusy(true);
    setError(null);
    try {
      for (const f of Array.from(files).slice(0, 4 - photos.length)) {
        const up = await uploadImage("run-photo", f, sessionId);
        setPhotos((p) => [...p, { id: up.id!, path: up.path!, url: up.url }]);
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: Photo) {
    try { await deleteUpload("run-photo", p.id); } catch (e) { setError(friendlyError(e)); return; }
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
