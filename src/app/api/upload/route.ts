import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { withActor } from "@/lib/api";
import { addPhoto, deletePhoto, fail, getEvent, getProfile, getSession, isEventStaff, setBanner, updateProfile } from "@/lib/db";
import { deleteFile, pathFromUrl, saveImage } from "@/lib/storage";

// multipart/form-data: kind = avatar | banner | run-photo, file, and target (event id or session id).
export async function POST(req: NextRequest) {
  return withActor(async (actor) => {
    const form = await req.formData();
    const kind = String(form.get("kind") ?? "");
    const target = String(form.get("target") ?? "");
    const file = form.get("file");
    if (!(file instanceof File)) fail("BAD_REQUEST");
    const f = file as File;
    if (kind === "avatar") {
      const old = (await getProfile(actor.id))?.avatar_url;
      const { url } = await saveImage(`avatars/${actor.id}`, f, actor.id);
      await updateProfile(actor.id, { avatar_url: url });
      await deleteFile(pathFromUrl(old));
      revalidatePath("/app/me");
      return { url };
    }
    if (kind === "banner") {
      const e = await getEvent(target);
      if (!e || !(await isEventStaff(actor, e))) fail("FORBIDDEN");
      const { url } = await saveImage(`event-banners/${target}`, f, actor.id);
      await setBanner(actor, target, url);
      await deleteFile(pathFromUrl(e!.banner_url));
      return { url };
    }
    if (kind === "run-photo") {
      const s = await getSession(target);
      if (!s || s.user_id !== actor.id) fail("FORBIDDEN");
      const { path, url } = await saveImage(`run-photos/${actor.id}/${target}`, f, actor.id);
      try {
        const id = await addPhoto(actor, target, path, url);
        return { id, path, url };
      } catch (e) {
        await deleteFile(path);
        throw e;
      }
    }
    fail("BAD_REQUEST");
  });
}

export async function DELETE(req: NextRequest) {
  return withActor(async (actor) => {
    const { kind, id } = (await req.json().catch(() => ({}))) as { kind?: string; id?: string };
    if (kind === "run-photo" && id) {
      const p = await deletePhoto(actor, id);
      await deleteFile(p.path);
      return { ok: true };
    }
    if (kind === "avatar") {
      const old = (await getProfile(actor.id))?.avatar_url;
      await updateProfile(actor.id, { avatar_url: null });
      await deleteFile(pathFromUrl(old));
      return { ok: true };
    }
    if (kind === "banner" && id) {
      const e = await getEvent(id);
      if (!e || !(await isEventStaff(actor, e))) fail("FORBIDDEN");
      await setBanner(actor, id, null);
      await deleteFile(pathFromUrl(e!.banner_url));
      return { ok: true };
    }
    fail("BAD_REQUEST");
  });
}
