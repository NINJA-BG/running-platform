"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { updateAppointmentAction, type ApptState } from "@/app/actions/social";
import { Alert, Field, inputDark } from "@/components/ui";
import { Submit } from "@/components/submit";
import { RUN_TYPES } from "@/lib/sports";

type Appt = { id: string; title: string; location: string | null; start_local: string; time: string; run_type: string | null; km: string; pace: string; dayLabel: string };

export function EditAppointment({ appt, shareId, isSeries, initialScope, laterCount }: { appt: Appt; shareId: string; isSeries: boolean; initialScope: "one" | "series"; laterCount: number }) {
  const [state, action] = useActionState<ApptState, FormData>(updateAppointmentAction, {});
  const [scope, setScope] = useState<"one" | "series">(isSeries ? initialScope : "one");
  const [type, setType] = useState(appt.run_type ?? "");
  return (
    <form action={action} className="flex flex-col gap-3.5 rounded-2xl border border-lime bg-card p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">แก้ไข{isSeries ? "ตาราง" : "นัด"}</h2>
        <Link href={`/plan/${shareId}`} className="text-sm text-muted">ปิด</Link>
      </div>
      <input type="hidden" name="id" value={appt.id} />
      <input type="hidden" name="share" value={shareId} />
      <input type="hidden" name="scope" value={scope} />
      <input type="hidden" name="run_type" value={type} />
      {isSeries && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink-2 p-1">
          <button type="button" aria-pressed={scope === "one"} onClick={() => setScope("one")} className={`min-h-11 rounded-lg px-2 text-[13px] leading-tight ${scope === "one" ? "bg-lime font-semibold text-ink" : "text-muted"}`}>เฉพาะ {appt.dayLabel}</button>
          <button type="button" aria-pressed={scope === "series"} onClick={() => setScope("series")} className={`min-h-11 rounded-lg px-2 text-[13px] leading-tight ${scope === "series" ? "bg-lime font-semibold text-ink" : "text-muted"}`}>วันนี้และครั้งถัดไป ({laterCount} วัน)</button>
        </div>
      )}
      <Field label="ชื่อ"><input name="title" defaultValue={appt.title} required minLength={2} maxLength={100} className={inputDark} /></Field>
      {scope === "one" ? (
        <Field label="วันเวลา"><input name="start" type="datetime-local" defaultValue={appt.start_local} required className={`${inputDark} h-12`} /></Field>
      ) : (
        <Field label="เวลาวิ่ง (ใช้กับทุกวันที่เลือก)" hint="วันที่ของแต่ละวันไม่เปลี่ยน"><input name="time" type="time" defaultValue={appt.time} className={`${inputDark} h-12`} /></Field>
      )}
      <Field label="สถานที่"><input name="location" defaultValue={appt.location ?? ""} maxLength={160} className={inputDark} /></Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">ประเภท</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {RUN_TYPES.map((t) => (
            <button key={t.id} type="button" aria-pressed={type === t.id} onClick={() => setType(type === t.id ? "" : t.id)} className={`min-h-10 truncate rounded-xl border px-1 text-[13px] ${type === t.id ? "border-lime bg-lime font-semibold text-ink" : "border-line-2 text-soft"}`}>{t.label.replace(" / ทำเวลา", "")}</button>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <Field label="ระยะ (กม.)"><input name="km" inputMode="decimal" defaultValue={appt.km} className={`${inputDark} h-12 text-center font-display text-lg`} /></Field>
        <Field label="เพซ /กม."><input name="pace" inputMode="numeric" defaultValue={appt.pace} placeholder="6:30" className={`${inputDark} h-12 text-center font-display text-lg`} /></Field>
      </div>
      {state.error && <Alert tone="bad">{state.error}</Alert>}
      {state.ok && <Alert tone="ok">{state.ok}</Alert>}
      <Submit className="min-h-13 font-display text-lg">บันทึกการแก้ไข</Submit>
    </form>
  );
}
