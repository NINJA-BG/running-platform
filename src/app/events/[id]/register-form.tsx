"use client";
import { useActionState, useState } from "react";
import { registerAction, type RegState } from "@/app/actions/registration";
import { Alert, Field, inputDark } from "@/components/ui";
import { Submit } from "@/components/submit";

type Dist = { distance_id: string; label: string; max_participants: number | null; registered: number };

export function RegisterForm({ eventId, distances }: { eventId: string; distances: Dist[] }) {
  const [state, action] = useActionState<RegState, FormData>(registerAction, {});
  const [pick, setPick] = useState(distances.length === 1 ? distances[0].distance_id : "");
  const [accept, setAccept] = useState(false);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="event_id" value={eventId} />
      <input type="hidden" name="distance_id" value={pick} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">เลือกระยะ</legend>
        <div className="flex flex-wrap gap-2">
          {distances.map((d) => {
            const full = d.max_participants !== null && d.registered >= d.max_participants;
            const on = pick === d.distance_id;
            return (
              <button key={d.distance_id} type="button" disabled={full} aria-pressed={on} onClick={() => setPick(d.distance_id)}
                className={`min-h-11 rounded-xl border-[1.5px] px-4 text-sm font-semibold ${full ? "border-line text-[#5a625e]" : on ? "border-lime bg-lime-soft text-lime" : "border-line-2 text-paper"}`}>
                {d.label}{full ? " · เต็ม" : d.max_participants ? ` · เหลือ ${d.max_participants - d.registered}` : ""}
              </button>
            );
          })}
        </div>
      </fieldset>
      <Field label="ชื่อบน BIB (ไม่บังคับ)"><input name="bib_name" maxLength={40} className={inputDark} placeholder="เช่น TON" /></Field>
      <label className="flex items-start gap-3 text-[13px] leading-relaxed text-soft">
        <input type="checkbox" name="accept" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-lime" />
        ยอมรับกติกาของงาน และยินยอมให้บันทึกตำแหน่ง GPS ระหว่างวิ่งเพื่อคำนวณผล
      </label>
      {state.error && <Alert tone="bad">{state.error}</Alert>}
      <Submit disabled={!pick || !accept} className="min-h-14 font-display text-lg" pendingText="กำลังสมัคร…">ยืนยันการสมัคร (ฟรี)</Submit>
      <p className="text-center text-xs text-muted">{!pick ? "เลือกระยะก่อน" : !accept ? "ติ๊กยอมรับกติกาก่อนสมัคร" : "ไม่มีค่าใช้จ่าย"}</p>
    </form>
  );
}
