"use client";
import { useActionState, useState } from "react";
import { createAppointment, type ApptState } from "@/app/actions/social";
import { Alert, Field, inputDark } from "@/components/ui";
import { Submit } from "@/components/submit";

export function NewAppointment({ defaultStart, friends, openInitially }: { defaultStart: string; friends: { user_id: string; display_name: string }[]; openInitially: boolean }) {
  const [open, setOpen] = useState(openInitially);
  const [state, action] = useActionState<ApptState, FormData>(createAppointment, {});
  const [target, setTarget] = useState("5000");
  const [vis, setVis] = useState<"friends" | "public">("friends");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [repeat, setRepeat] = useState<"none" | "daily" | "weekly" | "monthly">("none");
  const [count, setCount] = useState(4);
  const max = { none: 1, daily: 60, weekly: 52, monthly: 24 }[repeat];
  const unit = { none: "", daily: "วัน", weekly: "สัปดาห์", monthly: "เดือน" }[repeat];
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="min-h-12 rounded-full bg-lime font-semibold text-ink">+ นัดวิ่ง</button>;
  return (
    <form action={action} className="flex flex-col gap-3.5 rounded-2xl border border-line bg-card p-4">
      <div className="flex items-center justify-between"><h3 className="font-semibold">นัดวิ่งใหม่</h3><button type="button" onClick={() => setOpen(false)} className="text-sm text-muted">ปิด</button></div>
      <Field label="ชื่อนัด"><input name="title" required minLength={2} maxLength={100} placeholder="เช่น วิ่งเย็นวันพุธ" className={inputDark} /></Field>
      <Field label="วันเวลา"><input name="start" type="datetime-local" required defaultValue={defaultStart} className={inputDark} /></Field>
      <input type="hidden" name="repeat" value={repeat} />
      <input type="hidden" name="count" value={repeat === "none" ? 1 : Math.min(count, max)} />
      <fieldset><legend className="mb-2 text-sm font-medium">ทำซ้ำ</legend>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-ink-2 p-1">
          {([["none", "ครั้งเดียว"], ["daily", "รายวัน"], ["weekly", "รายสัปดาห์"], ["monthly", "รายเดือน"]] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={repeat === k} onClick={() => { setRepeat(k); setCount(k === "daily" ? 7 : k === "weekly" ? 4 : 3); }} className={`h-10 rounded-lg text-[13px] ${repeat === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{l}</button>
          ))}
        </div>
        {repeat !== "none" && (
          <div className="mt-2.5 flex items-center gap-3">
            <span className="text-sm text-soft">จำนวน</span>
            <button type="button" aria-label="ลด" onClick={() => setCount((c) => Math.max(2, c - 1))} className="flex size-10 items-center justify-center rounded-full border border-line-2 text-lg">−</button>
            <span className="min-w-16 text-center font-display text-xl font-semibold">{count}</span>
            <button type="button" aria-label="เพิ่ม" onClick={() => setCount((c) => Math.min(max, c + 1))} className="flex size-10 items-center justify-center rounded-full border border-line-2 text-lg">+</button>
            <span className="text-sm text-soft">ครั้ง ({count} {unit})</span>
          </div>
        )}
        {repeat === "weekly" && <p className="mt-1.5 text-xs text-muted">นัดวันเดียวกันของทุกสัปดาห์ ตามวันที่เลือกด้านบน</p>}
        {repeat === "monthly" && <p className="mt-1.5 text-xs text-muted">นัดวันที่เดียวกันของทุกเดือน (เดือนที่สั้นกว่าจะเป็นวันสุดท้ายของเดือน)</p>}
      </fieldset>
      <Field label="สถานที่ (ไม่บังคับ)"><input name="location" maxLength={160} className={inputDark} /></Field>
      <input type="hidden" name="target" value={target} />
      <fieldset><legend className="mb-2 text-sm font-medium">ระยะ</legend>
        <div className="flex flex-wrap gap-2">{([["5000", "5 กม."], ["10000", "10 กม."], ["21100", "21.1 กม."], ["", "ไม่กำหนด"]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={target === v} onClick={() => setTarget(v)} className={`min-h-10 rounded-full border-[1.5px] px-3.5 text-sm font-semibold ${target === v ? "border-lime bg-lime-soft text-lime" : "border-line-2"}`}>{l}</button>)}</div>
      </fieldset>
      <fieldset><legend className="mb-2 text-sm font-medium">ชวนเพื่อน (เฉพาะคนที่ติดตามกันทั้งสองฝ่าย)</legend>
        {friends.length === 0 ? <p className="text-xs text-muted">ยังไม่มีเพื่อนที่ติดตามกันทั้งสองฝ่าย</p> : (
          <div className="flex flex-wrap gap-2">{friends.map((f) => {
            const on = picked.has(f.user_id);
            return (
              <label key={f.user_id} className={`flex min-h-10 cursor-pointer items-center rounded-full border-[1.5px] px-3.5 text-[13px] ${on ? "border-lime bg-lime-soft text-lime" : "border-line-2"}`}>
                <input type="checkbox" name="invite" value={f.user_id} checked={on} onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(f.user_id)) n.delete(f.user_id); else n.add(f.user_id); return n; })} className="sr-only" />
                {on ? "✓ " : ""}{f.display_name}
              </label>
            );
          })}</div>
        )}
      </fieldset>
      <input type="hidden" name="visibility" value={vis} />
      <fieldset><legend className="mb-2 text-sm font-medium">ใครเห็นนัดนี้</legend>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink-2 p-1">{([["friends", "เฉพาะเพื่อน"], ["public", "สาธารณะ"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={vis === k} onClick={() => setVis(k)} className={`h-10 rounded-lg text-[13px] ${vis === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{l}</button>)}</div>
        <p className="mt-1.5 text-xs text-muted">{vis === "public" ? "ขึ้นในหน้าเว็บของคุณ ใครมีลิงก์ก็เห็น" : "เห็นเฉพาะเพื่อนที่ติดตามกันทั้งสองฝ่าย"}</p>
      </fieldset>
      {state.error && <Alert tone="bad">{state.error}</Alert>}
      {state.ok && <Alert tone="ok">{state.ok}</Alert>}
      <Submit className="min-h-13 font-display text-lg">{repeat === "none" ? "บันทึกนัดและส่งคำชวน" : `บันทึก ${count} นัดและส่งคำชวน`}</Submit>
    </form>
  );
}
