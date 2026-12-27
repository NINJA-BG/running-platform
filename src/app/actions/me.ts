"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError } from "@/lib/errors";
import { markAllRead as markAll, markRead, setPref, updateProfile, type Prefs } from "@/lib/db";
import { me, safePath } from "./_util";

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
    return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : NaN;
  };
  const w = num(d.weight_kg, 25, 250), h = num(d.height_cm, 90, 250);
  if (Number.isNaN(w)) return { error: "น้ำหนักต้องอยู่ระหว่าง 25–250 กก." };
  if (Number.isNaN(h)) return { error: "ส่วนสูงต้องอยู่ระหว่าง 90–250 ซม." };
  if (d.birth_date && (d.birth_date < "1900-01-01" || Date.parse(d.birth_date) >= Date.now())) return { error: "วันเกิดไม่ถูกต้อง" };
  const { user } = await me("/app/me");
  try {
    await updateProfile(user.id, {
      display_name: d.display_name, username: d.username || null, gender: (d.gender || null) as "male" | "female" | "other" | null,
      birth_date: d.birth_date || null, city: d.city || null, bio: d.bio || null, weight_kg: w, height_cm: h,
    });
  } catch (e) {
    return { error: friendlyError(e) };
  }
  revalidatePath("/app/me");
  return { ok: "บันทึกโปรไฟล์แล้ว" };
}

const PRIVACY = ["is_public", "show_on_leaderboard", "trim_route", "allow_follow", "widget_public"] as const;
const PREFS = ["event_open", "due", "invite", "appointment", "follow", "goal", "result", "km_split", "vibrate", "quiet_hours", "race_new"] as const;

export async function toggleSetting(form: FormData) {
  const key = String(form.get("key"));
  const value = form.get("value") === "1";
  const backTo = safePath(form.get("back"), "/app/me");
  const { user } = await me(backTo);
  if ((PRIVACY as readonly string[]).includes(key)) await updateProfile(user.id, { [key]: value });
  else if ((PREFS as readonly string[]).includes(key)) await setPref(user.id, key as keyof Prefs, value);
  revalidatePath(backTo);
  redirect(backTo);
}

export async function markAllRead() {
  const { user } = await me("/app/notifications");
  await markAll(user.id);
  revalidatePath("/app/notifications");
}

export async function openNotification(form: FormData) {
  const { user } = await me("/app/notifications");
  await markRead(user.id, String(form.get("id")));
  redirect(safePath(form.get("link"), "/app/notifications"));
}
