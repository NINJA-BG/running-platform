import type { NextRequest } from "next/server";
import { withActor } from "@/lib/api";
import { addGroupPhoto, dayResults, fail } from "@/lib/db";
import { deleteFile, saveImage } from "@/lib/storage";

// Group photo for a crew day: only people who signed up (and the host) can post or be tagged.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  return withActor(async (actor) => {
    const r = await dayResults(id);
    if (!r) fail("NOT_FOUND");
    const memberIds = r!.rows.map((x) => x.user_id);
    if (!memberIds.includes(actor.id)) fail("FORBIDDEN");
    const img = form?.get("image");
    if (!(img instanceof File) || img.size === 0) fail("BAD_FILE");
    let tags: unknown = [];
    try { tags = JSON.parse(String(form?.get("tags") ?? "[]")); } catch {}
    const saved = await saveImage(`day-photos/${id}`, img as File, actor.id);
    const link = r!.day.crew_id ? `/app/crews/${r!.day.crew_id}/day/${id}#photos` : `/plan/${r!.day.series_id ?? id}`;
    try {
      return await addGroupPhoto(actor, id, saved, tags, { memberIds, title: r!.day.title, link });
    } catch (e) {
      await deleteFile(saved.path).catch(() => {});
      throw e;
    }
  });
}
