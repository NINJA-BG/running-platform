"use client";
import { useActionState, useState } from "react";
import type { CrewState } from "@/app/actions/crews";
import { Alert, Field, inputDark } from "@/components/ui";
import { Submit } from "@/components/submit";
import { shrinkImage } from "@/lib/upload-client";
import { CameraIcon } from "@/components/icons";

type Init = { id?: string; name?: string; description?: string | null; join_mode?: "open" | "approval"; visibility?: "public" | "private"; photo_url?: string | null };

export function CrewForm({ action, init = {}, submitLabel }: { action: (s: CrewState, f: FormData) => Promise<CrewState>; init?: Init; submitLabel: string }) {
  const [state, formAction] = useActionState(action, {});
  const [mode, setMode] = useState<"open" | "approval">(init.join_mode ?? "open");
  const [vis, setVis] = useState<"public" | "private">(init.visibility ?? "public");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const preview = photo?.url ?? init.photo_url ?? null;
  async function pick(f?: File) {
    if (!f) return;
    setBusy(true);
    try { const b = await shrinkImage(f, 1200); setPhoto({ blob: b, url: URL.createObjectURL(b) }); } catch {} finally { setBusy(false); }
  }
  const submit = (fd: FormData) => {
    fd.delete("photo_pick");
    if (photo) fd.set("photo", new File([photo.blob], "crew.jpg", { type: "image/jpeg" }));
    return formAction(fd);
  };
  return (
    <form action={submit} className="flex flex-col gap-4">
      {init.id && <input type="hidden" name="id" value={init.id} />}
      <input type="hidden" name="join_mode" value={mode} />
      <input type="hidden" name="visibility" value={vis} />
      <label className="relative mx-auto flex size-28 cursor-pointer items-center justify-center overflow-hidden rounded-3xl border-2 border-dashed border-line-2 bg-ink-2 text-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="รูปแก๊ง" className="absolute inset-0 size-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-xs"><CameraIcon size={24} />{busy ? "…" : "รูปแก๊ง"}</span>}
        <input name="photo_pick" type="file" accept="image/*" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 opacity-0" />
      </label>
      <Field label="ชื่อแก๊ง"><input name="name" defaultValue={init.name} required minLength={2} maxLength={60} placeholder="เช่น แก๊งวิ่งเช้าสวนลุม" className={inputDark} /></Field>
      <Field label="แนะนำแก๊ง (ไม่บังคับ)"><textarea name="description" defaultValue={init.description ?? ""} rows={3} maxLength={500} placeholder="วิ่งกันวันไหน ที่ไหน เพซประมาณเท่าไหร่" className={`${inputDark} py-2`} /></Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">ใครเห็นแก๊งนี้</legend>
        <div className="grid grid-cols-2 gap-2">
          {([["public", "สาธารณะ", "ทุกคนค้นเจอ เห็นตาราง และกดเข้าได้"], ["private", "เฉพาะคนที่เชิญ", "ไม่ขึ้นในรายการ เข้าได้จากลิงก์/QR เชิญเท่านั้น"]] as const).map(([k, l, h]) => (
            <button key={k} type="button" aria-pressed={vis === k} onClick={() => setVis(k)} className={`flex flex-col rounded-xl border-[1.5px] px-3.5 py-2.5 text-left ${vis === k ? "border-lime bg-lime-soft" : "border-line-2"}`}>
              <span className={`font-semibold ${vis === k ? "text-lime" : ""}`}>{l}</span><span className="text-xs text-muted">{h}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">การเข้าแก๊ง</legend>
        <div className="flex flex-col gap-2">
          {([["open", "จอยได้ทันที", "กดเข้าแล้วเป็นสมาชิกเลย ไม่ต้องรอ"], ["approval", "ต้องอนุมัติก่อน", "คนที่กดขอเข้า หัวแก๊ง/แอดมินต้องกดรับก่อน"]] as const).map(([k, l, h]) => (
            <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={`flex flex-col rounded-xl border-[1.5px] px-3.5 py-2.5 text-left ${mode === k ? "border-lime bg-lime-soft" : "border-line-2"}`}>
              <span className={`font-semibold ${mode === k ? "text-lime" : ""}`}>{l}</span><span className="text-xs text-muted">{h}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {state.error && <Alert tone="bad">{state.error}</Alert>}
      {state.ok && <Alert tone="ok">{state.ok}</Alert>}
      <Submit className="min-h-13 font-display text-lg" disabled={busy}>{submitLabel}</Submit>
    </form>
  );
}
