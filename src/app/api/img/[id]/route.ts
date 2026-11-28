import type { NextRequest } from "next/server";
import { db } from "@/lib/firebase/admin";
import { isFirebaseConfigured } from "@/lib/config";
import { IMAGES, type StoredImage } from "@/lib/storage";

// Serves pictures kept in Firestore. Ids are random UUIDs; files never change, so cache for a year.
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isFirebaseConfigured() || !/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const snap = await db().collection(IMAGES).doc(id).get();
  if (!snap.exists) return new Response("Not found", { status: 404 });
  const img = snap.data() as StoredImage;
  const bytes = img.data instanceof Uint8Array ? img.data : Buffer.from(img.data as unknown as ArrayBuffer);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": img.content_type,
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
