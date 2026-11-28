"use client";
import { useActionState } from "react";
import { saveProfile, type MeState } from "@/app/actions/me";
import { Alert, Field, inputDark } from "@/components/ui";
import { Submit } from "@/components/submit";
import type { Profile } from "@/lib/auth";

export function ProfileForm({ p }: { p: Profile }) {
  const [state, action] = useActionState<MeState, FormData>(saveProfile, {});
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <Field label="ชื่อที่แสดง"><input name="display_name" defaultValue={p.display_name} required maxLength={80} className={inputDark} /></Field>
      <Field label="ชื่อผู้ใช้" hint="ใช้เป็นลิงก์หน้าเว็บของคุณ /u/ชื่อผู้ใช้ (a-z 0-9 _ .)"><input name="username" defaultValue={p.username ?? ""} pattern="[a-z0-9_.]{3,30}" maxLength={30} autoCapitalize="none" className={inputDark} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="เพศ" hint="ใช้จัดอันดับตามเพศ">
          <select name="gender" defaultValue={p.gender ?? ""} className={inputDark}>
            <option value="">ไม่ระบุ</option><option value="male">ชาย</option><option value="female">หญิง</option><option value="other">อื่น ๆ</option>
          </select>
        </Field>
        <Field label="วันเกิด" hint="ใช้จัดกลุ่มอายุ"><input name="birth_date" type="date" defaultValue={p.birth_date ?? ""} className={inputDark} /></Field>
      </div>
      <Field label="จังหวัด / เมือง"><input name="city" defaultValue={p.city ?? ""} maxLength={80} className={inputDark} /></Field>
      <Field label="แนะนำตัว"><textarea name="bio" defaultValue={p.bio ?? ""} maxLength={300} rows={2} className={`${inputDark} py-2.5`} /></Field>
      <p className="text-xs leading-relaxed text-muted">น้ำหนักและส่วนสูงใช้ประมาณพลังงานหลังวิ่ง เห็นเฉพาะคุณ ไม่กรอกก็ได้</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="น้ำหนัก (กก.)"><input name="weight_kg" type="number" step="0.1" min={25} max={250} defaultValue={p.weight_kg ?? ""} className={inputDark} /></Field>
        <Field label="ส่วนสูง (ซม.)"><input name="height_cm" type="number" step="0.1" min={90} max={250} defaultValue={p.height_cm ?? ""} className={inputDark} /></Field>
      </div>
      {state.error && <Alert tone="bad">{state.error}</Alert>}
      {state.ok && <Alert tone="ok">{state.ok}</Alert>}
      <Submit>บันทึกโปรไฟล์</Submit>
    </form>
  );
}
