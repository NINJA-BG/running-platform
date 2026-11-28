"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { config } from "@/lib/config";

export type FormState = { error?: string; ok?: string };

function safeNext(next: unknown) {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/app";
}

async function origin() {
  if (config.siteUrl) return config.siteUrl.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

const loginSchema = z.object({ email: z.string().trim().email("อีเมลไม่ถูกต้อง"), password: z.string().min(1, "ใส่รหัสผ่าน") });

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: friendlyError(error) };
  redirect(safeNext(form.get("next")));
}

const registerSchema = z.object({
  display_name: z.string().trim().min(1, "ใส่ชื่อที่จะแสดง").max(80),
  email: z.string().trim().email("อีเมลไม่ถูกต้อง"),
  password: z.string().min(8, "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร"),
  accept: z.literal("on", { message: "ต้องยอมรับเงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว" }),
});

export async function register(_: FormState, form: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse({
    display_name: form.get("display_name"),
    email: form.get("email"),
    password: form.get("password"),
    accept: form.get("accept"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.display_name },
      emailRedirectTo: `${await origin()}/auth/callback?next=/app`,
    },
  });
  if (error) return { error: friendlyError(error) };
  if (data.session) {
    await supabase.from("consents").insert({ user_id: data.user!.id, consent_type: "terms" });
    redirect("/app");
  }
  return { ok: "ส่งลิงก์ยืนยันไปที่อีเมลแล้ว เปิดอีเมลแล้วกดลิงก์เพื่อเริ่มใช้งาน" };
}

export async function forgot(_: FormState, form: FormData): Promise<FormState> {
  const email = z.string().trim().email().safeParse(form.get("email"));
  if (!email.success) return { error: "อีเมลไม่ถูกต้อง" };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: `${await origin()}/auth/callback?next=/reset` });
  if (error) return { error: friendlyError(error) };
  return { ok: "ถ้าอีเมลนี้มีบัญชี เราได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว" };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const pw = z.string().min(8).safeParse(form.get("password"));
  if (!pw.success) return { error: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร" };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: pw.data });
  if (error) return { error: friendlyError(error) };
  redirect("/app");
}
