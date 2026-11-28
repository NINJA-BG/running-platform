"use client";

// Shrink a photo on the phone before upload (keeps uploads small and fast).
export async function shrinkImage(file: File, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}

export async function uploadImage(kind: "avatar" | "banner" | "run-photo", file: File, target = "", max = 1600) {
  const blob = await shrinkImage(file, max);
  const fd = new FormData();
  fd.set("kind", kind);
  fd.set("target", target);
  fd.set("file", new File([blob], "image.jpg", { type: blob.type || "image/jpeg" }));
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  const json = (await res.json().catch(() => ({}))) as { error?: string; url?: string; id?: string; path?: string };
  if (!res.ok || json.error) throw new Error(json.error ?? `HTTP_${res.status}`);
  return json as { url: string; id?: string; path?: string };
}

export async function deleteUpload(kind: "avatar" | "banner" | "run-photo", id = "") {
  const res = await fetch("/api/upload", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, id }) });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok || json.error) throw new Error(json.error ?? `HTTP_${res.status}`);
}
