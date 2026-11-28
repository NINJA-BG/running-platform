"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { squareImage, uploadImage } from "@/lib/upload-client";
import { Avatar } from "@/components/ui";
import { friendlyError } from "@/lib/errors";

export function AvatarPicker({ url, name }: { url: string | null; name: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState(url);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const up = await uploadImage("avatar", await squareImage(file, 512), "", 512);
      const publicUrl = up.url;
      setCurrent(publicUrl);
      router.refresh();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <label className="relative cursor-pointer" aria-label="เปลี่ยนรูปโปรไฟล์">
        <Avatar url={current} name={name} size={72} />
        <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex size-7 items-center justify-center rounded-full border-2 border-ink bg-lime text-xs text-ink">{busy ? "…" : "✎"}</span>
        <input type="file" accept="image/*" disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 opacity-0" />
      </label>
      {error && <p role="alert" className="text-xs text-bad-dark">{error}</p>}
    </div>
  );
}
