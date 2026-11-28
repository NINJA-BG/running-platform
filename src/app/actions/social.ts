"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { bangkokLocalToIso } from "@/lib/format";

async function uid() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  return { supabase, id: data.user.id };
}

export async function toggleFollow(form: FormData) {
  const target = String(form.get("user_id") ?? "");
  const back = String(form.get("back") ?? "/app/friends");
  const { supabase, id } = await uid();
  if (form.get("follow") === "1") {
    const { error } = await supabase.from("follows").insert({ follower_id: id, followee_id: target });
    if (error && !/duplicate/i.test(error.message)) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(friendlyError(error))}`);
  } else {
    await supabase.from("follows").delete().eq("follower_id", id).eq("followee_id", target);
  }
  revalidatePath(back);
  redirect(back);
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
  const parsed = groupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { supabase } = await uid();
  const target = Number(parsed.data.target);
  const { data, error } = await supabase.rpc("create_group_run", {
    p_name: parsed.data.name,
    p_start_at: bangkokLocalToIso(parsed.data.start),
    p_mode: parsed.data.mode,
    p_target_m: Number.isFinite(target) && target > 0 ? target : null,
    p_meeting_point: parsed.data.mode === "same_place" ? parsed.data.meeting_point ?? "" : "",
  });
  if (error) return { error: friendlyError(error) };
  redirect(`/app/groups/${(data as { id: string }).id}?created=1`);
}

export async function joinGroup(_: GroupState, form: FormData): Promise<GroupState> {
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) return { error: "รหัสกลุ่มมี 4 ตัว เช่น 7Q4K" };
  const { supabase } = await uid();
  const { data, error } = await supabase.rpc("join_group_run", { p_code: code });
  if (error) return { error: friendlyError(error) };
  redirect(`/app/groups/${data}`);
}

export async function leaveGroup(form: FormData) {
  const group = String(form.get("group_id") ?? "");
  const { supabase, id } = await uid();
  await supabase.from("group_run_members").delete().eq("group_id", group).eq("user_id", id);
  redirect("/app/groups");
}

export type ApptState = { error?: string; ok?: string };

const apptSchema = z.object({
  title: z.string().trim().min(2, "ตั้งชื่อนัดก่อนบันทึก").max(100),
  start: z.string().min(1, "เลือกวันเวลา"),
  target: z.string(),
  location: z.string().max(160).optional(),
  visibility: z.enum(["friends", "public"]),
});

export async function createAppointment(_: ApptState, form: FormData): Promise<ApptState> {
  const parsed = apptSchema.safeParse({
    title: form.get("title"),
    start: form.get("start"),
    target: form.get("target") ?? "",
    location: form.get("location") ?? "",
    visibility: form.get("visibility"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { supabase, id } = await uid();
  const startIso = bangkokLocalToIso(parsed.data.start);
  if (Date.parse(startIso) < Date.now() - 3600e3) return { error: "เวลานัดต้องเป็นเวลาในอนาคต" };
  const target = Number(parsed.data.target);
  const { data, error } = await supabase
    .from("run_appointments")
    .insert({
      owner_id: id,
      title: parsed.data.title,
      start_at: startIso,
      target_m: Number.isFinite(target) && target > 0 ? target : null,
      location: parsed.data.location || null,
      visibility: parsed.data.visibility,
    })
    .select("id")
    .single();
  if (error) return { error: friendlyError(error) };
  const invitees = form.getAll("invite").map(String).filter(Boolean);
  let failed = 0;
  for (const u of invitees) {
    const { error: e2 } = await supabase.from("appointment_invites").insert({ appointment_id: data.id, user_id: u });
    if (e2) failed++;
  }
  revalidatePath("/app/calendar");
  return { ok: `บันทึกนัดแล้ว${invitees.length - failed > 0 ? ` ส่งคำชวนถึง ${invitees.length - failed} คน` : ""} · จะเตือนก่อน 1 วัน และ 30 นาที${failed ? ` (ชวนไม่สำเร็จ ${failed} คน)` : ""}` };
}

export async function deleteAppointment(form: FormData) {
  const { supabase } = await uid();
  await supabase.from("run_appointments").delete().eq("id", String(form.get("id")));
  revalidatePath("/app/calendar");
  redirect("/app/calendar");
}

export async function respondInvite(form: FormData) {
  const { supabase, id } = await uid();
  const status = form.get("status") === "accepted" ? "accepted" : "declined";
  await supabase.from("appointment_invites").update({ status }).eq("appointment_id", String(form.get("appointment_id"))).eq("user_id", id);
  const back = String(form.get("back") ?? "/app/calendar");
  revalidatePath(back);
  redirect(back);
}
