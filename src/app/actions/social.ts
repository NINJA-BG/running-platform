"use server";
import { saveImage } from "@/lib/storage";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError } from "@/lib/errors";
import { bangkokLocalToIso } from "@/lib/format";
import * as db from "@/lib/db";
import { me, safePath } from "./_util";

export async function toggleFollow(form: FormData) {
  const target = String(form.get("user_id") ?? "");
  const backTo = safePath(form.get("back"), "/app/friends");
  const { actor } = await me(backTo);
  try {
    if (form.get("follow") === "1") await db.follow(actor, target);
    else await db.unfollow(actor, target);
  } catch (e) {
    redirect(`${backTo}${backTo.includes("?") ? "&" : "?"}error=${encodeURIComponent(friendlyError(e))}`);
  }
  revalidatePath(backTo);
  redirect(backTo);
}

export type GroupState = { error?: string };

const groupSchema = z.object({
  name: z.string().trim().min(2, "ตั้งชื่อกลุ่มก่อน เพื่อนจะได้รู้ว่าเข้ากลุ่มไหน").max(100),
  start: z.string().min(1, "เลือกวันเวลาเริ่ม"),
  mode: z.enum(["same_place", "anywhere"]),
  target: z.string(),
  meeting_point: z.string().max(160).optional(),
});

export async function createGroup(_: GroupState, form: FormData): Promise<GroupState> {
  const parsed = groupSchema.safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { actor } = await me("/app/groups");
  const target = Number(parsed.data.target);
  let id = "";
  try {
    const g = await db.createGroup(actor, {
      name: parsed.data.name,
      start_at: bangkokLocalToIso(parsed.data.start),
      mode: parsed.data.mode,
      target_m: Number.isFinite(target) && target >= 100 && target <= 200000 ? Math.round(target) : null,
      meeting_point: parsed.data.mode === "same_place" ? parsed.data.meeting_point ?? "" : null,
    });
    id = g!.id;
  } catch (e) {
    return { error: friendlyError(e) };
  }
  // Optional group photo (shrunk on the phone first). A failed photo doesn't block the group.
  const photo = form.get("photo");
  if (photo instanceof File && photo.size > 0) {
    try {
      const { url } = await saveImage(`group-photos/${id}`, photo, actor.id);
      await db.setGroupPhoto(actor, id, url);
    } catch { /* group still created */ }
  }
  redirect(`/app/groups/${id}?created=1`);
}

export async function joinGroup(_: GroupState, form: FormData): Promise<GroupState> {
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) return { error: "รหัสกลุ่มมี 4 ตัว เช่น 7Q4K" };
  const { actor } = await me(`/g/${code}`);
  let id = "";
  try {
    id = await db.joinGroup(actor, code);
  } catch (e) {
    return { error: friendlyError(e) };
  }
  redirect(`/app/groups/${id}`);
}

export async function leaveGroup(form: FormData) {
  const { actor } = await me("/app/groups");
  await db.leaveGroup(actor, String(form.get("group_id") ?? ""));
  redirect("/app/groups");
}

export type ApptState = { error?: string; ok?: string };

const apptSchema = z.object({
  title: z.string().trim().min(2, "ตั้งชื่อนัดก่อนบันทึก").max(100),
  start: z.string().min(1, "เลือกวันเวลา"),
  target: z.string(),
  location: z.string().max(160).optional(),
  visibility: z.enum(["friends", "public"]),
  repeat: z.enum(["none", "daily", "weekly", "monthly"]).default("none"),
  count: z.coerce.number().int().min(1).max(60).default(1),
});

export async function createAppointment(_: ApptState, form: FormData): Promise<ApptState> {
  const parsed = apptSchema.safeParse({
    title: form.get("title"), start: form.get("start"), target: form.get("target") ?? "",
    location: form.get("location") ?? "", visibility: form.get("visibility"),
    repeat: form.get("repeat") ?? "none", count: form.get("count") ?? 1,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { actor } = await me("/app/calendar");
  const startIso = bangkokLocalToIso(parsed.data.start);
  if (Date.parse(startIso) < Date.now() - 3600e3) return { error: "เวลานัดต้องเป็นเวลาในอนาคต" };
  const target = Number(parsed.data.target);
  try {
    const r = await db.createAppointment(actor, {
      title: parsed.data.title, start_at: startIso,
      target_m: Number.isFinite(target) && target >= 100 && target <= 200000 ? Math.round(target) : null,
      location: parsed.data.location || null, visibility: parsed.data.visibility,
    }, form.getAll("invite").map(String).filter(Boolean), {
      repeat: parsed.data.repeat === "none" ? null : parsed.data.repeat, count: parsed.data.count,
    });
    revalidatePath("/app/calendar");
    const many = r.ids.length > 1 ? ` ${r.ids.length} ครั้ง` : "";
    return { ok: `บันทึกนัด${many}แล้ว${r.sent > 0 ? ` ส่งคำชวนถึง ${r.sent} คน` : ""} · เตือนทุกนัดตามเวลาที่ผู้ดูแลตั้งไว้${r.failed ? ` (ชวนไม่สำเร็จ ${r.failed} คน)` : ""}` };
  } catch (e) {
    return { error: friendlyError(e) };
  }
}

export async function deleteAppointment(form: FormData) {
  const { actor } = await me("/app/calendar");
  try { await db.deleteAppointment(actor, String(form.get("id")), form.get("scope") === "series" ? "series" : "one"); } catch {}
  revalidatePath("/app/calendar");
  redirect("/app/calendar");
}

export async function respondInvite(form: FormData) {
  const backTo = safePath(form.get("back"), "/app/calendar");
  const { actor } = await me(backTo);
  const status = form.get("status") === "accepted" ? "accepted" : "declined";
  try { await db.respondInvite(actor, String(form.get("appointment_id")), status); } catch {}
  revalidatePath(backTo);
  redirect(backTo);
}

export async function deleteGroupPhoto(form: FormData) {
  const groupId = String(form.get("group_id"));
  const { actor } = await me(`/app/groups/${groupId}`);
  try {
    const p = await db.deleteGroupPhoto(actor, String(form.get("photo_id")));
    const { deleteFile } = await import("@/lib/storage");
    await deleteFile(p.path).catch(() => {});
  } catch {}
  revalidatePath(`/app/groups/${groupId}`);
  redirect(`/app/groups/${groupId}#photos`);
}
