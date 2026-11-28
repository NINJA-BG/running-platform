import "server-only";
import { randomUUID } from "node:crypto";
import { bucket, storageConfigured } from "@/lib/firebase/admin";
import { fail } from "@/lib/db/core";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // phones shrink photos before upload

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// Saves a file to Firebase Storage. The URL carries an unguessable download token;
// storage.rules deny all direct client access, so only the server writes files.
export async function saveImage(folder: string, file: File): Promise<{ path: string; url: string }> {
  if (!storageConfigured()) fail("STORAGE_NOT_CONFIGURED");
  const ext = TYPES[file.type];
  if (!ext) fail("BAD_FILE_TYPE");
  if (file.size > MAX_UPLOAD_BYTES) fail("FILE_TOO_LARGE");
  const buf = Buffer.from(await file.arrayBuffer());
  // Check magic bytes, not just the declared type.
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50;
  const isWebp = buf.subarray(8, 12).toString("ascii") === "WEBP";
  if (!(isJpg || isPng || isWebp)) fail("BAD_FILE_TYPE");
  const path = `${folder}/${randomUUID()}.${ext}`;
  const token = randomUUID();
  const b = bucket();
  await b.file(path).save(buf, { contentType: file.type, resumable: false, metadata: { cacheControl: "public, max-age=31536000", metadata: { firebaseStorageDownloadTokens: token } } });
  const url = `https://firebasestorage.googleapis.com/v0/b/${b.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
  return { path, url };
}

export async function deleteFile(path: string | null | undefined) {
  if (!path || !storageConfigured()) return;
  await bucket().file(path).delete({ ignoreNotFound: true }).catch(() => {});
}

// Our own download URLs encode the object path; recover it to delete old files.
export function pathFromUrl(url: string | null | undefined) {
  const m = url?.match(/\/o\/([^?]+)\?alt=media/);
  return m ? decodeURIComponent(m[1]) : null;
}
