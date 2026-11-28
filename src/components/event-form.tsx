"use client";
import { useActionState } from "react";
import type { OrgState } from "@/app/actions/org";
import { Alert, Field, inputLight } from "@/components/ui";
import { Submit } from "@/components/submit";

export type EventValues = {
  id?: string; name?: string; code?: string; description?: string | null; rules?: string | null; category_id?: string | null;
  event_type?: string; competition_type?: string; start_at?: string; end_at?: string; reg_start_at?: string; reg_end_at?: string;
  location_name?: string | null; lat?: number | null; lng?: number | null; max_participants?: number | null;
};

export function EventForm({ action, orgId, categories, v = {}, isNew, locked }: { action: (s: OrgState, f: FormData) => Promise<OrgState>; orgId: string; categories: { id: string; name: string }[]; v?: EventValues; isNew: boolean; locked?: boolean }) {
  const [state, formAction] = useActionState(action, {});
  const sel = `${inputLight} pr-8`;
  return (
    <form action={formAction} className="flex flex-col gap-5 rounded-2xl border border-line-light bg-white p-5">
      <input type="hidden" name="organizer_id" value={orgId} />
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        <Field dark={false} label="ชื่อกิจกรรม"><input name="name" required minLength={3} maxLength={160} defaultValue={v.name} className={inputLight} /></Field>
        <Field dark={false} label="รหัสกิจกรรม" hint="A-Z 0-9 3–8 ตัว ใช้นำหน้าเลขสมัคร เช่น BKK10"><input name="code" required pattern="[A-Za-z0-9]{3,8}" defaultValue={v.code} readOnly={!isNew && locked} className={`${inputLight} uppercase`} /></Field>
      </div>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
        <Field dark={false} label="รูปแบบงาน"><select name="event_type" defaultValue={v.event_type ?? "virtual"} className={sel}><option value="virtual">Virtual Run</option><option value="onsite">On-site</option></select></Field>
        <Field dark={false} label="การแข่งขัน" hint="สะสมระยะ: อันดับจากระยะรวม · Race: อันดับจากเวลา"><select name="competition_type" defaultValue={v.competition_type ?? "distance"} className={sel}><option value="distance">สะสมระยะ (Distance Challenge)</option><option value="race">Race Competition</option></select></Field>
        <Field dark={false} label="หมวดหมู่"><select name="category_id" defaultValue={v.category_id ?? ""} className={sel}><option value="">ไม่ระบุ</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      </div>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
        <Field dark={false} label="เปิดรับสมัคร"><input name="reg_start_at" type="datetime-local" required defaultValue={v.reg_start_at} className={inputLight} /></Field>
        <Field dark={false} label="ปิดรับสมัคร"><input name="reg_end_at" type="datetime-local" required defaultValue={v.reg_end_at} className={inputLight} /></Field>
        <Field dark={false} label="เริ่มงาน" hint="Virtual: เริ่มนับการวิ่ง"><input name="start_at" type="datetime-local" required defaultValue={v.start_at} className={inputLight} /></Field>
        <Field dark={false} label="จบงาน" hint="Virtual: ปิดส่งผล"><input name="end_at" type="datetime-local" required defaultValue={v.end_at} className={inputLight} /></Field>
      </div>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
        <Field dark={false} label="สถานที่ (On-site)"><input name="location_name" maxLength={200} defaultValue={v.location_name ?? ""} className={inputLight} /></Field>
        <Field dark={false} label="ละติจูด (ไม่บังคับ)"><input name="lat" type="number" step="any" min={-90} max={90} defaultValue={v.lat ?? ""} className={inputLight} /></Field>
        <Field dark={false} label="ลองจิจูด (ไม่บังคับ)"><input name="lng" type="number" step="any" min={-180} max={180} defaultValue={v.lng ?? ""} className={inputLight} /></Field>
        <Field dark={false} label="รับสูงสุด (คน)" hint="เว้นว่าง = ไม่จำกัด"><input name="max_participants" type="number" min={1} defaultValue={v.max_participants ?? ""} className={inputLight} /></Field>
      </div>
      {isNew && <Field dark={false} label="ระยะที่เปิดรับ (กม.)" hint="คั่นด้วยจุลภาค เช่น 5, 10, 21.1 · เพิ่ม/แก้ทีหลังได้"><input name="distances" defaultValue="5, 10" className={inputLight} /></Field>}
      <Field dark={false} label="รายละเอียดกิจกรรม"><textarea name="description" rows={4} maxLength={5000} defaultValue={v.description ?? ""} className={`${inputLight} py-2`} /></Field>
      <Field dark={false} label="กติกา"><textarea name="rules" rows={3} maxLength={5000} defaultValue={v.rules ?? ""} className={`${inputLight} py-2`} /></Field>
      {state.error && <Alert dark={false} tone="bad">{state.error}</Alert>}
      {state.ok && <Alert dark={false} tone="ok">{state.ok}</Alert>}
      <div className="flex justify-end"><Submit tone="blue">{isNew ? "สร้างเป็นร่าง" : "บันทึกการแก้ไข"}</Submit></div>
    </form>
  );
}
