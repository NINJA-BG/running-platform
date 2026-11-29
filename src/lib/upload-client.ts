"use client";

const LIMIT = 850 * 1024; // the server keeps pictures in Firestore (max ~900 KB each)

// Decode any photo the phone can show (including iPhone HEIC) into something we can draw.
export async function decode(file: File): Promise<{ img: CanvasImageSource; w: number; h: number }> {
  try {
    const bmp = await createImageBitmap(file);
    return { img: bmp, w: bmp.width, h: bmp.height };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const el = new Image();
      el.decoding = "async";
      el.src = url;
      await el.decode();
      return { img: el, w: el.naturalWidth, h: el.naturalHeight };
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

// Shrink a photo on the phone before upload (small, fast, always JPEG under the limit).
export async function shrinkImage(file: File, max = 1280): Promise<Blob> {
  const { img, w, h } = await decode(file);
  let size = max;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = Math.min(1, size / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const quality = attempt < 2 ? 0.82 : 0.72;
    const blob: Blob | null = await new Promise((res) => c.toBlob(res, "image/jpeg", quality));
    if (blob && blob.size <= LIMIT) return blob;
    size = Math.round(size * 0.8);
  }
  throw new Error("FILE_TOO_LARGE");
}

// Centre-crop to a square (profile pictures), output JPEG.
export async function squareImage(file: File, size = 512): Promise<File> {
  const { img, w, h } = await decode(file);
  const side = Math.min(w, h);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  c.getContext("2d")!.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
  const blob: Blob | null = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.88));
  if (!blob) throw new Error("BAD_FILE_TYPE");
  return new File([blob], "avatar.jpg", { type: "image/jpeg" });
}

export async function uploadImage(kind: "avatar" | "banner" | "run-photo", file: File, target = "", max = 1280) {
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
