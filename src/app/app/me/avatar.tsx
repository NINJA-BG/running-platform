"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserClient } from "@/lib/supabase/client";
import { Avatar } from "@/components/ui";
import { friendlyError } from "@/lib/errors";

export function AvatarPicker({ userId, url, name }: { userId: string; url: string | null; name: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState(url);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const bmp = await createImageBitmap(file);
      const size = Math.min(bmp.width, bmp.height);
      const c = document.createElement("canvas");
      c.width = c.height = 512;
      c.getContext("2d")!.drawImage(bmp, (bmp.width - size) / 2, (bmp.height - size) / 2, size, size, 0, 0, 512, 512);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.88));
      const supabase = getBrowserClient();
      const path = `${userId}/avatar-${Date.now()}.jpg`;
      const up = await supabase.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: true });
      if (up.error) throw up.error;
      const publicUrl = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
      const { error: e } = await supabase.from("user_profiles").update({ avatar_url: publicUrl }).eq("user_id", userId);
      if (e) throw e;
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
