import "server-only";
import { randomUUID } from "node:crypto";
import { bucket, db, hasCloudStorage } from "@/lib/firebase/admin";
import { fail } from "@/lib/db/core";

// Images are stored in Firestore by default (free plan, no Cloud Storage needed).
// Set IMAGE_STORE=storage to use Firebase Cloud Storage instead (needs the Blaze plan).
const FIRESTORE_MAX = 900 * 1024; // a Firestore document holds up to 1 MiB
const STORAGE_MAX = 4 * 1024 * 1024;
export const IMAGES = "images";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export type StoredImage = { owner: string; folder: string; content_type: string; size: number; data: Buffer; created_at: string };

export async function saveImage(folder: string, file: File, owner = ""): Promise<{ path: string; url: string }> {
  const ext = TYPES[file.type];
  if (!ext) fail("BAD_FILE_TYPE");
  const buf = Buffer.from(await file.arrayBuffer());
  // Check magic bytes, not just the declared type.
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50;
  const isWebp = buf.subarray(8, 12).toString("ascii") === "WEBP";
  if (!(isJpg || isPng || isWebp)) fail("BAD_FILE_TYPE");

  if (hasCloudStorage()) {
    if (buf.length > STORAGE_MAX) fail("FILE_TOO_LARGE");
    const path = `${folder}/${randomUUID()}.${ext}`;
    const token = randomUUID();
    const b = bucket();
    await b.file(path).save(buf, { contentType: file.type, resumable: false, metadata: { cacheControl: "public, max-age=31536000", metadata: { firebaseStorageDownloadTokens: token } } });
    return { path, url: `https://firebasestorage.googleapis.com/v0/b/${b.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}` };
  }

  if (buf.length > FIRESTORE_MAX) fail("FILE_TOO_LARGE");
  const id = randomUUID(); // unguessable: the id is the access key for the picture
  await db().collection(IMAGES).doc(id).set({ owner, folder, content_type: file.type, size: buf.length, data: buf, created_at: new Date().toISOString() } satisfies StoredImage);
  return { path: `${IMAGES}/${id}`, url: `/api/img/${id}` };
}

export async function deleteFile(path: string | null | undefined) {
  if (!path) return;
  if (path.startsWith(`${IMAGES}/`)) {
    await db().collection(IMAGES).doc(path.slice(IMAGES.length + 1)).delete().catch(() => {});
    return;
  }
  if (hasCloudStorage()) await bucket().file(path).delete({ ignoreNotFound: true }).catch(() => {});
}

// Recover the stored path from a public URL, to delete old files.
export function pathFromUrl(url: string | null | undefined) {
  const own = url?.match(/^\/api\/img\/([0-9a-f-]{36})$/);
  if (own) return `${IMAGES}/${own[1]}`;
  const m = url?.match(/\/o\/([^?]+)\?alt=media/);
  return m ? decodeURIComponent(m[1]) : null;
}
