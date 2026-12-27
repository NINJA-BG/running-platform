"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { friendlyError } from "@/lib/errors";
import * as db from "@/lib/db";
import { adminAuth } from "@/lib/firebase/admin";
import { me, safePath, back } from "./_util";

export async function reviewOrganizer(form: FormData) {
  const backTo = safePath(form.get("back"), "/admin/organizers");
  const { actor } = await me(backTo);
  try {
    await db.reviewOrganizer(actor, String(form.get("id")), String(form.get("status")) as db.OrgStatus, String(form.get("reason") ?? "") || null);
  } catch (e) {
    back(backTo, "error", friendlyError(e));
  }
  revalidatePath(backTo);
  back(backTo, "ok", "บันทึกแล้ว");
}

export async function updateUser(form: FormData) {
  const backTo = safePath(form.get("back"), "/admin/users");
  const { actor } = await me(backTo);
  const id = String(form.get("id"));
  const role = form.get("role") ? (String(form.get("role")) as "runner" | "admin") : undefined;
  const status = form.get("status") ? (String(form.get("status")) as "active" | "suspended") : undefined;
  try {
    await db.adminUpdateUser(actor, id, { role, status });
    // Also block sign-in at Firebase Auth and end existing sessions.
    if (status) {
      await adminAuth().updateUser(id, { disabled: status === "suspended" });
      if (status === "suspended") await adminAuth().revokeRefreshTokens(id);
    }
  } catch (e) {
    back(backTo, "error", friendlyError(e));
  }
  revalidatePath(backTo);
  back(backTo, "ok", "บันทึกแล้ว");
}

export async function saveCategory(form: FormData) {
  const { actor } = await me("/admin/categories");
  const name = String(form.get("name") ?? "").trim();
  const slug = String(form.get("slug") ?? "").trim().toLowerCase();
  if (!name || name.length > 60 || !/^[a-z0-9-]{2,40}$/.test(slug)) back("/admin/categories", "error", "ใส่ชื่อ และชื่อย่อ a-z 0-9 -");
  try {
    await db.saveCategory(actor, { name, slug, sort: Number(form.get("sort") ?? 0) || 0 });
  } catch (e) {
    back("/admin/categories", "error", friendlyError(e));
  }
  revalidatePath("/admin/categories");
  back("/admin/categories", "ok", "เพิ่มหมวดหมู่แล้ว");
}

export async function deleteCategory(form: FormData) {
  const { actor } = await me("/admin/categories");
  try { await db.deleteCategory(actor, String(form.get("id"))); } catch {}
  revalidatePath("/admin/categories");
  redirect("/admin/categories");
}

export async function saveReminders(form: FormData) {
  const backTo = "/admin/notifications";
  const { actor } = await me(backTo);
  try {
    await db.saveReminderConfig(actor, {
      advance_enabled: form.get("advance_enabled") === "on",
      advance_hours: Number(form.get("advance_hours")),
      before_enabled: form.get("before_enabled") === "on",
      before_minutes: Number(form.get("before_minutes")),
      start_enabled: form.get("start_enabled") === "on",
    });
  } catch (e) {
    back(backTo, "error", friendlyError(e));
  }
  revalidatePath(backTo);
  back(backTo, "ok", "บันทึกเวลาแจ้งเตือนแล้ว");
}

export async function enableStravaWebhook() {
  const backTo = "/admin/integrations";
  const { user } = await me(backTo);
  if (user.role !== "admin") back(backTo, "error", "เฉพาะผู้ดูแลระบบ");
  const { subscribe } = await import("@/lib/strava");
  const { absoluteUrl } = await import("@/lib/qr");
  try {
    await subscribe(await absoluteUrl("/api/strava/webhook"));
  } catch (e) {
    const d = (e as { detail?: string }).detail;
    back(backTo, "error", `${friendlyError(e)}${d ? ` (Strava: ${d})` : ""}`);
  }
  revalidatePath(backTo);
  back(backTo, "ok", "เปิดซิงก์อัตโนมัติกับ Strava แล้ว");
}

// Pull the PATRUNNING race calendar now (admins only).
export async function syncRacesNow() {
  const { actor } = await me("/races");
  if (actor.role !== "admin") back("/races", "error", "เฉพาะแอดมิน");
  try {
    const r = await db.syncRaces(Date.now(), { force: true });
    revalidatePath("/races");
    back("/races", "ok", r.ran ? `ซิงก์แล้ว: ใหม่ ${r.added} · อัปเดต ${r.updated}` : "ซิงก์แล้ว");
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    console.error(e);
    back("/races", "error", "ดึงข้อมูลจาก PATRUNNING ไม่ได้ตอนนี้ ลองใหม่อีกครั้ง");
  }
}
