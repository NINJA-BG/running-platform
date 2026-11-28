"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { bangkokLocalToIso } from "@/lib/format";

export type OrgState = { error?: string; ok?: string };

async function sb() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/org");
  return { supabase, uid: data.user.id };
}

const applySchema = z.object({
  name: z.string().trim().min(2, "ใส่ชื่อผู้จัดงาน").max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/, "ชื่อย่อใช้ a-z 0-9 และ - ยาว 3–60 ตัว"),
  description: z.string().max(1000).optional(),
  contact_email: z.string().email("อีเมลติดต่อไม่ถูกต้อง").or(z.literal("")),
});

export async function applyOrganizer(_: OrgState, form: FormData): Promise<OrgState> {
  const p = applySchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const { supabase } = await sb();
  const { data, error } = await supabase.rpc("apply_organizer", { p_name: p.data.name, p_slug: p.data.slug, p_description: p.data.description ?? "", p_contact_email: p.data.contact_email });
  if (error) return { error: friendlyError(error) };
  redirect(`/org/${data}`);
}

const eventSchema = z.object({
  organizer_id: z.string().uuid(),
  name: z.string().trim().min(3, "ชื่อกิจกรรมต้องยาวอย่างน้อย 3 ตัวอักษร").max(160),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,8}$/, "รหัสกิจกรรมใช้ A-Z 0-9 ยาว 3–8 ตัว (ใช้นำหน้าเลขสมัคร)"),
  description: z.string().max(5000).optional(),
  rules: z.string().max(5000).optional(),
  category_id: z.string().optional(),
  event_type: z.enum(["onsite", "virtual"]),
  competition_type: z.enum(["distance", "race"]),
  start_at: z.string().min(1, "ใส่วันเริ่มงาน"),
  end_at: z.string().min(1, "ใส่วันจบงาน"),
  reg_start_at: z.string().min(1, "ใส่วันเปิดรับสมัคร"),
  reg_end_at: z.string().min(1, "ใส่วันปิดรับสมัคร"),
  location_name: z.string().max(200).optional(),
  lat: z.string().optional(),
  lng: z.string().optional(),
  max_participants: z.string().optional(),
});

function eventRow(d: z.infer<typeof eventSchema>) {
  const iso = (v: string) => bangkokLocalToIso(v);
  const row = {
    name: d.name, code: d.code, description: d.description || null, rules: d.rules || null,
    category_id: d.category_id || null, event_type: d.event_type, competition_type: d.competition_type,
    start_at: iso(d.start_at), end_at: iso(d.end_at), reg_start_at: iso(d.reg_start_at), reg_end_at: iso(d.reg_end_at),
    location_name: d.location_name || null,
    location: d.lat && d.lng && Number.isFinite(+d.lat) && Number.isFinite(+d.lng) ? `SRID=4326;POINT(${+d.lng} ${+d.lat})` : null,
    max_participants: d.max_participants && +d.max_participants > 0 ? Math.floor(+d.max_participants) : null,
  };
  if (Date.parse(row.end_at) <= Date.parse(row.start_at)) return { error: "วันจบงานต้องหลังวันเริ่มงาน" };
  if (Date.parse(row.reg_end_at) <= Date.parse(row.reg_start_at)) return { error: "วันปิดรับสมัครต้องหลังวันเปิดรับ" };
  if (Date.parse(row.reg_start_at) > Date.parse(row.end_at)) return { error: "ต้องเปิดรับสมัครก่อนงานจบ" };
  return { row };
}

export async function createEvent(_: OrgState, form: FormData): Promise<OrgState> {
  const p = eventSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const r = eventRow(p.data);
  if ("error" in r) return { error: r.error };
  const { supabase, uid } = await sb();
  const { data, error } = await supabase.from("events").insert({ ...r.row, organizer_id: p.data.organizer_id, created_by: uid }).select("id").single();
  if (error) return { error: friendlyError(error) };
  const dists = String(form.get("distances") ?? "").split(",").map((s) => parseFloat(s.trim())).filter((n) => n > 0 && n <= 1000);
  if (dists.length) {
    await supabase.from("event_distances").insert(dists.map((k, i) => ({ event_id: data.id, label: `${k} กม.`, distance_m: Math.round(k * 1000), sort: i })));
  }
  redirect(`/org/${p.data.organizer_id}/events/${data.id}?created=1`);
}

export async function updateEvent(_: OrgState, form: FormData): Promise<OrgState> {
  const p = eventSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const r = eventRow(p.data);
  if ("error" in r) return { error: r.error };
  const id = String(form.get("id"));
  const { supabase } = await sb();
  const { error } = await supabase.from("events").update(r.row).eq("id", id);
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/org/${p.data.organizer_id}/events/${id}`);
  return { ok: "บันทึกแล้ว" };
}

export async function setEventStatus(form: FormData) {
  const id = String(form.get("id"));
  const back = String(form.get("back"));
  const { supabase } = await sb();
  const { error } = await supabase.rpc("set_event_status", { p_event: id, p_status: String(form.get("status")), p_reason: String(form.get("reason") ?? "") || null });
  const sep = back.includes("?") ? "&" : "?";
  if (error) redirect(`${back}${sep}error=${encodeURIComponent(friendlyError(error))}`);
  revalidatePath(back);
  redirect(`${back}${sep}ok=${encodeURIComponent("เปลี่ยนสถานะแล้ว")}`);
}

export async function addDistance(form: FormData) {
  const back = String(form.get("back"));
  const k = parseFloat(String(form.get("km")));
  const label = String(form.get("label") ?? "").trim() || `${k} กม.`;
  const max = parseInt(String(form.get("max") ?? ""), 10);
  const cutoff = parseInt(String(form.get("cutoff_min") ?? ""), 10);
  if (!(k > 0 && k <= 1000)) redirect(`${back}?error=${encodeURIComponent("ระยะต้องมากกว่า 0 กม.")}`);
  const { supabase } = await sb();
  const { error } = await supabase.from("event_distances").insert({
    event_id: String(form.get("event_id")), label, distance_m: Math.round(k * 1000),
    max_participants: max > 0 ? max : null, cutoff_seconds: cutoff > 0 ? cutoff * 60 : null, sort: Math.round(k * 10),
  });
  if (error) redirect(`${back}?error=${encodeURIComponent(friendlyError(error))}`);
  revalidatePath(back);
  redirect(back);
}

export async function removeDistance(form: FormData) {
  const back = String(form.get("back"));
  const { supabase } = await sb();
  const { error } = await supabase.from("event_distances").delete().eq("id", String(form.get("id")));
  if (error) redirect(`${back}?error=${encodeURIComponent("ลบไม่ได้ อาจมีคนสมัครระยะนี้แล้ว")}`);
  revalidatePath(back);
  redirect(back);
}

export async function verifyResult(form: FormData) {
  const back = String(form.get("back"));
  const { supabase } = await sb();
  const status = String(form.get("status"));
  const { error } = await supabase.rpc("verify_result", { p_result: String(form.get("id")), p_status: status, p_reason: String(form.get("reason") ?? "") || null });
  const sep = back.includes("?") ? "&" : "?";
  if (error) redirect(`${back}${sep}error=${encodeURIComponent(friendlyError(error))}`);
  revalidatePath(back);
  redirect(`${back}${sep}ok=${encodeURIComponent(status === "verified" ? "Verify แล้ว" : status === "rejected" ? "Reject แล้ว" : "เปลี่ยนสถานะแล้ว")}`);
}

export async function addMember(form: FormData) {
  const org = String(form.get("org"));
  const { supabase } = await sb();
  const { error } = await supabase.rpc("add_org_member", { p_org: org, p_email: String(form.get("email") ?? "") });
  if (error) redirect(`/org/${org}/team?error=${encodeURIComponent(friendlyError(error))}`);
  revalidatePath(`/org/${org}/team`);
  redirect(`/org/${org}/team?ok=1`);
}

export async function removeMember(form: FormData) {
  const org = String(form.get("org"));
  const { supabase } = await sb();
  await supabase.from("organizer_members").delete().eq("organizer_id", org).eq("user_id", String(form.get("user_id")));
  revalidatePath(`/org/${org}/team`);
  redirect(`/org/${org}/team`);
}

export async function saveRoute(distanceId: string, coords: [number, number][], checkpoints: { name: string; lat: number; lng: number; radius_m: number }[]): Promise<OrgState> {
  if (coords.length < 2) return { error: "เส้นทางต้องมีอย่างน้อย 2 จุด" };
  const { supabase } = await sb();
  const { error } = await supabase.rpc("save_event_route", {
    p_distance: distanceId,
    p_geojson: { type: "LineString", coordinates: coords },
    p_checkpoints: checkpoints,
  });
  if (error) return { error: friendlyError(error) };
  return { ok: "บันทึกเส้นทางแล้ว" };
}
