"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError } from "@/lib/errors";
import { bangkokLocalToIso } from "@/lib/format";
import * as db from "@/lib/db";
import type { EventStatus, ResultStatus } from "@/lib/db";
import { me, safePath, back } from "./_util";
import { genCode } from "@/lib/run-engine";
import { deleteFile, saveImage } from "@/lib/storage";

export type OrgState = { error?: string; ok?: string };

const applySchema = z.object({
  name: z.string().trim().min(2, "ใส่ชื่อผู้จัดงาน").max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/, "ชื่อย่อใช้ a-z 0-9 และ - ยาว 3–60 ตัว"),
  description: z.string().max(1000).optional(),
  contact_email: z.string().email("อีเมลติดต่อไม่ถูกต้อง").or(z.literal("")),
});

export async function applyOrganizer(_: OrgState, form: FormData): Promise<OrgState> {
  const p = applySchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const { actor } = await me("/org/new");
  let id = "";
  try {
    id = await db.applyOrganizer(actor, { name: p.data.name, slug: p.data.slug, description: p.data.description ?? "", contact_email: p.data.contact_email });
  } catch (e) {
    return { error: friendlyError(e) };
  }
  redirect(`/org/${id}`);
}

const eventSchema = z.object({
  organizer_id: z.string().min(1),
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
  source_url: z.string().url().max(1000).optional().or(z.literal("")),
});

function eventRow(d: z.infer<typeof eventSchema>): { row: db.EventInput } | { error: string } {
  const iso = (v: string) => bangkokLocalToIso(v);
  const lat = Number(d.lat), lng = Number(d.lng);
  const row: db.EventInput = {
    name: d.name, code: d.code, description: d.description || null, rules: d.rules || null,
    category_id: d.category_id || null, event_type: d.event_type, competition_type: d.competition_type,
    start_at: iso(d.start_at), end_at: iso(d.end_at), reg_start_at: iso(d.reg_start_at), reg_end_at: iso(d.reg_end_at),
    location_name: d.location_name || null,
    location: d.lat && d.lng && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null,
    max_participants: d.max_participants && +d.max_participants > 0 ? Math.floor(+d.max_participants) : null,
    ...(d.source_url ? { source_url: /^https?:\/\//.test(d.source_url) ? d.source_url : null } : {}),
  };
  if ([row.start_at, row.end_at, row.reg_start_at, row.reg_end_at].some((x) => !x || Number.isNaN(Date.parse(x)))) return { error: "วันเวลาไม่ถูกต้อง" };
  if (Date.parse(row.end_at) <= Date.parse(row.start_at)) return { error: "วันจบงานต้องหลังวันเริ่มงาน" };
  if (Date.parse(row.reg_end_at) <= Date.parse(row.reg_start_at)) return { error: "วันปิดรับสมัครต้องหลังวันเปิดรับ" };
  if (Date.parse(row.reg_start_at) > Date.parse(row.end_at)) return { error: "ต้องเปิดรับสมัครก่อนงานจบ" };
  return { row };
}

export async function createEvent(_: OrgState, form: FormData): Promise<OrgState> {
  const raw = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  // The short form leaves the code empty: generate one.
  const autoCode = !String(raw.code ?? "").trim();
  if (autoCode) raw.code = genCode(5);
  if (!raw.competition_type) raw.competition_type = "distance";
  const p = eventSchema.safeParse(raw);
  if (!p.success) return { error: p.error.issues[0].message };
  const r = eventRow(p.data);
  if ("error" in r) return { error: r.error };
  const { actor } = await me(`/org/${p.data.organizer_id}`);
  const dists = String(form.get("distances") ?? "").split(",").map((s) => parseFloat(s.trim())).filter((n) => n >= 0.1 && n <= 1000);
  if (!dists.length) return { error: "ใส่ระยะอย่างน้อย 1 ระยะ เช่น 5, 10" };
  let id = "";
  for (let attempt = 0; ; attempt++) {
    try {
      id = await db.createEvent(actor, p.data.organizer_id, r.row, dists);
      break;
    } catch (e) {
      if (autoCode && (e as Error).message === "CODE_TAKEN" && attempt < 5) { r.row.code = genCode(5); continue; }
      return { error: friendlyError(e) };
    }
  }
  // Optional banner, already shrunk on the phone.
  const banner = form.get("banner");
  let note = "";
  if (banner instanceof File && banner.size > 0) {
    let saved: { path: string; url: string } | null = null;
    try {
      saved = await saveImage(`event-banners/${id}`, banner, actor.id);
      await db.setBanner(actor, id, saved.url);
    } catch {
      if (saved) await deleteFile(saved.path).catch(() => {});
      note = "&banner=failed";
    }
  }
  if (form.get("submit_now") === "on") {
    try { await db.setEventStatus(actor, id, "pending_approval", null); } catch { /* stays a draft; the page shows what's missing */ }
  }
  redirect(`/org/${p.data.organizer_id}/events/${id}?created=1${note}`);
}

export async function updateEvent(_: OrgState, form: FormData): Promise<OrgState> {
  const p = eventSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const r = eventRow(p.data);
  if ("error" in r) return { error: r.error };
  const id = String(form.get("id"));
  const { actor } = await me(`/org/${p.data.organizer_id}`);
  try {
    await db.updateEvent(actor, id, r.row);
  } catch (e) {
    return { error: friendlyError(e) };
  }
  revalidatePath(`/org/${p.data.organizer_id}/events/${id}`);
  return { ok: "บันทึกแล้ว" };
}

export async function setEventStatus(form: FormData) {
  const id = String(form.get("id"));
  const backTo = safePath(form.get("back"), "/org");
  const { actor } = await me(backTo);
  try {
    await db.setEventStatus(actor, id, String(form.get("status")) as EventStatus, String(form.get("reason") ?? "") || null);
  } catch (e) {
    back(backTo, "error", friendlyError(e));
  }
  revalidatePath(backTo);
  back(backTo, "ok", "เปลี่ยนสถานะแล้ว");
}

export async function addDistance(form: FormData) {
  const backTo = safePath(form.get("back"), "/org");
  const k = parseFloat(String(form.get("km")));
  const label = String(form.get("label") ?? "").trim().slice(0, 40) || `${k} กม.`;
  const max = parseInt(String(form.get("max") ?? ""), 10);
  const cutoff = parseInt(String(form.get("cutoff_min") ?? ""), 10);
  if (!(k >= 0.1 && k <= 1000)) back(backTo, "error", "ระยะต้องอยู่ระหว่าง 0.1–1000 กม.");
  const { actor } = await me(backTo);
  try {
    await db.addDistance(actor, String(form.get("event_id")), {
      label, distance_m: Math.round(k * 1000), max_participants: max > 0 ? max : null, cutoff_seconds: cutoff > 0 ? cutoff * 60 : null, sort: Math.round(k * 10),
    });
  } catch (e) {
    back(backTo, "error", friendlyError(e));
  }
  revalidatePath(backTo);
  redirect(backTo);
}

export async function removeDistance(form: FormData) {
  const backTo = safePath(form.get("back"), "/org");
  const { actor } = await me(backTo);
  try {
    await db.removeDistance(actor, String(form.get("event_id")), String(form.get("id")));
  } catch (e) {
    back(backTo, "error", friendlyError(e));
  }
  revalidatePath(backTo);
  redirect(backTo);
}

export async function verifyResult(form: FormData) {
  const backTo = safePath(form.get("back"), "/org");
  const { actor } = await me(backTo);
  const status = String(form.get("status")) as ResultStatus;
  try {
    await db.verifyResult(actor, String(form.get("id")), status, String(form.get("reason") ?? "") || null);
  } catch (e) {
    back(backTo, "error", friendlyError(e));
  }
  revalidatePath(backTo);
  back(backTo, "ok", status === "verified" ? "Verify แล้ว" : status === "rejected" ? "Reject แล้ว" : "เปลี่ยนสถานะแล้ว");
}

export async function addMember(form: FormData) {
  const org = String(form.get("org"));
  const { actor } = await me(`/org/${org}/team`);
  try {
    await db.addOrgMember(actor, org, String(form.get("email") ?? ""));
  } catch (e) {
    redirect(`/org/${org}/team?error=${encodeURIComponent(friendlyError(e))}`);
  }
  revalidatePath(`/org/${org}/team`);
  redirect(`/org/${org}/team?ok=1`);
}

export async function removeMember(form: FormData) {
  const org = String(form.get("org"));
  const { actor } = await me(`/org/${org}/team`);
  try { await db.removeOrgMember(actor, org, String(form.get("user_id"))); } catch {}
  revalidatePath(`/org/${org}/team`);
  redirect(`/org/${org}/team`);
}

export async function saveRoute(eventId: string, distanceId: string, coords: [number, number][], checkpoints: { name: string; lat: number; lng: number; radius_m: number }[]): Promise<OrgState> {
  if (!Array.isArray(coords) || coords.length < 2) return { error: "เส้นทางต้องมีอย่างน้อย 2 จุด" };
  if (coords.length > 5000 || checkpoints.length > 50) return { error: "เส้นทางยาวเกินไป" };
  const { actor } = await me("/org");
  try {
    await db.saveRoute(actor, eventId, distanceId, coords.map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) })), checkpoints.map((c) => ({ name: String(c.name ?? ""), lat: Number(c.lat), lng: Number(c.lng), radius_m: Number(c.radius_m) })));
  } catch (e) {
    return { error: friendlyError(e) };
  }
  return { ok: "บันทึกเส้นทางแล้ว" };
}

export type ImportState = { error?: string; data?: import("@/lib/event-import").ImportedEvent & { imageData: string | null } };

/** Reads an event page's public metadata so the organizer can review and edit it before creating the event. */
export async function importEventLink(orgId: string, url: string): Promise<ImportState> {
  await me(`/org/${orgId}`);
  const { parseEventHtml, isBlockedHost } = await import("@/lib/event-import");
  const { safeFetch } = await import("@/lib/safe-fetch");
  let host = "";
  try { host = new URL(url.trim()).hostname; } catch { return { error: "ลิงก์ไม่ถูกต้อง วางลิงก์ที่ขึ้นต้นด้วย https://" }; }
  if (isBlockedHost(host)) return { error: `${host} ไม่อนุญาตให้ดึงข้อมูลงานจากเว็บโดยไม่ได้รับอนุญาตเป็นลายลักษณ์อักษร ใช้ลิงก์เพจของผู้จัดงานแทน หรือกรอกเอง` };
  try {
    const page = await safeFetch(url, { maxBytes: 3_000_000, accept: "text/html,application/xhtml+xml" });
    if (!/html|xml/.test(page.type)) return { error: "ลิงก์นี้ไม่ใช่หน้าเว็บ" };
    const data = parseEventHtml(page.body.toString("utf8"), page.url);
    let imageData: string | null = null;
    if (data.image) {
      try {
        const img = await safeFetch(data.image, { maxBytes: 4_000_000, accept: "image/*" });
        if (/^image\/(jpeg|png|webp)/.test(img.type)) imageData = `data:${img.type.split(";")[0]};base64,${img.body.toString("base64")}`;
      } catch { /* the organizer can pick a banner themselves */ }
    }
    if (!data.name && !data.description) return { error: "อ่านข้อมูลงานจากหน้านี้ไม่ได้ ลองลิงก์หน้ารายละเอียดของงาน หรือกรอกเอง" };
    return { data: { ...data, imageData } };
  } catch (e) {
    const m = (e as Error).message;
    return { error: m === "BAD_URL" ? "เปิดลิงก์นี้ไม่ได้ ใช้ลิงก์เว็บสาธารณะที่ขึ้นต้นด้วย https://" : m === "TOO_LARGE" ? "หน้านี้ใหญ่เกินไป" : "เปิดหน้านี้ไม่ได้ตอนนี้ ลองอีกครั้งหรือกรอกเอง" };
  }
}
