import type { NextRequest } from "next/server";
import { withActor } from "@/lib/api";
import { addGroupPhoto, fail } from "@/lib/db";
import { deleteFile, saveImage } from "@/lib/storage";

// multipart: image (the finished picture, already resized on the phone) + tags (JSON [{user_id,x,y}])
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  return withActor(async (actor) => {
    const img = form?.get("image");
    if (!(img instanceof File) || img.size === 0) fail("BAD_FILE");
    let tags: unknown = [];
    try { tags = JSON.parse(String(form?.get("tags") ?? "[]")); } catch {}
    const saved = await saveImage(`group-photos/${id}`, img as File, actor.id);
    try {
      return await addGroupPhoto(actor, id, saved, tags);
    } catch (e) {
      await deleteFile(saved.path).catch(() => {});
      throw e;
    }
  });
}
