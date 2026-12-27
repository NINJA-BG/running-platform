"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as db from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import { saveImage } from "@/lib/storage";
import { me, back } from "./_util";

export type CrewState = { error?: string; ok?: string };

async function photoFrom(form: FormData, crewKey: string, uid: string) {
  const f = form.get("photo");
  if (!(f instanceof File) || f.size === 0) return null;
  try { return (await saveImage(`crew-photos/${crewKey}`, f, uid)).url; } catch { return null; }
}

export async function createCrewAction(_: CrewState, form: FormData): Promise<CrewState> {
  const { actor } = await me("/app/crews/new");
  let id = "";
  try {
    const r = await db.createCrew(actor, {
      name: String(form.get("name") ?? ""), description: String(form.get("description") ?? ""),
      join_mode: form.get("join_mode") === "approval" ? "approval" : "open",
      visibility: form.get("visibility") === "private" ? "private" : "public",
    });
    id = r.id;
    const url = await photoFrom(form, id, actor.id);
    if (url) await db.updateCrew(actor, id, { photo_url: url });
  } catch (e) {
    return { error: friendlyError(e) };
  }
  redirect(`/app/crews/${id}?created=1`);
}

export async function updateCrewAction(_: CrewState, form: FormData): Promise<CrewState> {
  const id = String(form.get("id"));
  const { actor } = await me(`/app/crews/${id}`);
  try {
    const url = await photoFrom(form, id, actor.id);
    await db.updateCrew(actor, id, {
      name: String(form.get("name") ?? ""), description: String(form.get("description") ?? ""),
      join_mode: form.get("join_mode") === "approval" ? "approval" : "open",
      visibility: form.get("visibility") === "private" ? "private" : "public", ...(url ? { photo_url: url } : {}),
    });
  } catch (e) {
    return { error: friendlyError(e) };
  }
  revalidatePath(`/app/crews/${id}`);
  return { ok: "บันทึกแล้ว" };
}

export async function joinCrewAction(form: FormData) {
  const id = String(form.get("id"));
  const from = String(form.get("from") ?? `/app/crews/${id}`);
  const { actor } = await me(from);
  let q = "";
  try {
    const r = await db.joinCrew(actor, id, { code: form.get("code") ? String(form.get("code")) : null });
    q = r.status === "active" ? "joined=1" : "pending=1";
  } catch (e) {
    q = `error=${encodeURIComponent(friendlyError(e))}`;
  }
  revalidatePath(`/app/crews/${id}`);
  redirect(`/app/crews/${id}?${q}`);
}

export async function memberAction(form: FormData) {
  const id = String(form.get("id")), user = String(form.get("user")), op = String(form.get("op"));
  const path = `/app/crews/${id}?tab=members`;
  const { actor } = await me(path);
  try {
    if (op === "approve" || op === "reject") await db.decideMember(actor, id, user, op === "approve");
    else if (op === "admin" || op === "member") await db.setMemberRole(actor, id, user, op);
    else if (op === "remove") await db.removeMember(actor, id, user);
  } catch (e) {
    back(path, "error", friendlyError(e));
  }
  revalidatePath(`/app/crews/${id}`);
  redirect(path);
}

export async function leaveCrewAction(form: FormData) {
  const id = String(form.get("id"));
  const { actor } = await me(`/app/crews/${id}`);
  try { await db.removeMember(actor, id, actor.id); } catch (e) { back(`/app/crews/${id}`, "error", friendlyError(e)); }
  revalidatePath("/app/crews");
  redirect("/app/crews");
}

export async function deleteCrewAction(form: FormData) {
  const id = String(form.get("id"));
  const { actor } = await me(`/app/crews/${id}`);
  try { await db.deleteCrew(actor, id); } catch (e) { back(`/app/crews/${id}?tab=settings`, "error", friendlyError(e)); }
  revalidatePath("/app/crews");
  redirect("/app/crews");
}

export async function toggleDayAction(form: FormData) {
  const appt = String(form.get("appt")), crew = String(form.get("crew"));
  const going = form.get("going") === "1";
  const backTo = String(form.get("back") ?? `/app/crews/${crew}`);
  const { actor } = await me(backTo);
  try { await db.toggleDay(actor, appt, going); } catch (e) { back(backTo, "error", friendlyError(e)); }
  revalidatePath(`/app/crews/${crew}`);
  revalidatePath("/app");
  revalidatePath("/app/calendar");
  redirect(backTo);
}
