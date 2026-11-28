"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";

function go(back: string, key: "ok" | "error", msg: string): never {
  redirect(`${back}${back.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`);
}

export async function reviewOrganizer(form: FormData) {
  const back = String(form.get("back") ?? "/admin/organizers");
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_organizer", { p_org: String(form.get("id")), p_status: String(form.get("status")), p_reason: String(form.get("reason") ?? "") || null });
  if (error) go(back, "error", friendlyError(error));
  revalidatePath(back);
  go(back, "ok", "บันทึกแล้ว");
}

export async function updateUser(form: FormData) {
  const back = String(form.get("back") ?? "/admin/users");
  const supabase = await createClient();
  const patch: Record<string, string> = {};
  if (form.get("role")) patch.role = String(form.get("role"));
  if (form.get("status")) patch.status = String(form.get("status"));
  const { error } = await supabase.from("users").update(patch).eq("id", String(form.get("id")));
  if (error) go(back, "error", friendlyError(error));
  revalidatePath(back);
  go(back, "ok", "บันทึกแล้ว");
}

export async function saveCategory(form: FormData) {
  const supabase = await createClient();
  const name = String(form.get("name") ?? "").trim();
  const slug = String(form.get("slug") ?? "").trim().toLowerCase();
  if (!name || !/^[a-z0-9-]{2,40}$/.test(slug)) go("/admin/categories", "error", "ใส่ชื่อ และชื่อย่อ a-z 0-9 -");
  const { error } = await supabase.from("event_categories").insert({ name, slug, sort: Number(form.get("sort") ?? 0) || 0 });
  if (error) go("/admin/categories", "error", friendlyError(error));
  revalidatePath("/admin/categories");
  go("/admin/categories", "ok", "เพิ่มหมวดหมู่แล้ว");
}

export async function deleteCategory(form: FormData) {
  const supabase = await createClient();
  await supabase.from("event_categories").delete().eq("id", String(form.get("id")));
  revalidatePath("/admin/categories");
  redirect("/admin/categories");
}
