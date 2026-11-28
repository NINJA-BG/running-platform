"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";

export type MeState = { error?: string; ok?: string };

const profileSchema = z.object({
  display_name: z.string().trim().min(1, "ใส่ชื่อที่จะแสดง").max(80),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_.]{3,30}$/, "ชื่อผู้ใช้ใช้ a-z 0-9 _ . ยาว 3–30 ตัว").or(z.literal("")),
  gender: z.enum(["male", "female", "other", ""]),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
  city: z.string().max(80),
  bio: z.string().max(300),
  weight_kg: z.string(),
  height_cm: z.string(),
});

export async function saveProfile(_: MeState, form: FormData): Promise<MeState> {
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const num = (v: string, min: number, max: number) => {
    if (!v.trim()) return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
  };
  const w = num(d.weight_kg, 25, 250), h = num(d.height_cm, 90, 250);
  if (Number.isNaN(w)) return { error: "น้ำหนักต้องอยู่ระหว่าง 25–250 กก." };
  if (Number.isNaN(h)) return { error: "ส่วนสูงต้องอยู่ระหว่าง 90–250 ซม." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { error } = await supabase.from("user_profiles").update({
    display_name: d.display_name, username: d.username || null, gender: d.gender || null, birth_date: d.birth_date || null,
    city: d.city || null, bio: d.bio || null, weight_kg: w, height_cm: h,
  }).eq("user_id", auth.user.id);
  if (error) return { error: friendlyError(error) };
  revalidatePath("/app/me");
  return { ok: "บันทึกโปรไฟล์แล้ว" };
}

const PRIVACY = ["is_public", "show_on_leaderboard", "trim_route", "allow_follow"] as const;
const PREFS = ["event_open", "due", "invite", "appointment", "follow", "goal", "result", "km_split", "vibrate", "quiet_hours"] as const;

export async function toggleSetting(form: FormData) {
  const key = String(form.get("key"));
  const value = form.get("value") === "1";
  const back = String(form.get("back") ?? "/app/me");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  if ((PRIVACY as readonly string[]).includes(key)) {
    await supabase.from("user_profiles").update({ [key]: value }).eq("user_id", auth.user.id);
    if (key === "show_on_leaderboard") {
      if (value) await supabase.from("consents").insert({ user_id: auth.user.id, consent_type: "leaderboard" });
      else await supabase.from("consents").update({ revoked_at: new Date().toISOString() }).eq("user_id", auth.user.id).eq("consent_type", "leaderboard").is("revoked_at", null);
    }
  } else if ((PREFS as readonly string[]).includes(key)) {
    await supabase.from("notification_prefs").update({ [key]: value }).eq("user_id", auth.user.id);
  }
  revalidatePath(back);
  redirect(back);
}

export async function markAllRead() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", auth.user.id).is("read_at", null);
  revalidatePath("/app/notifications");
}

export async function openNotification(form: FormData) {
  const id = String(form.get("id"));
  const link = String(form.get("link") || "/app/notifications");
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
  redirect(link.startsWith("/") ? link : "/app/notifications");
}
