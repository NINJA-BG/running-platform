"use client";
import { useActionState, useState } from "react";
import { createGroup, type GroupState } from "@/app/actions/social";
import { Alert, Field, inputDark } from "@/components/ui";
import { Submit } from "@/components/submit";

export function CreateGroupForm({ defaultStart }: { defaultStart: string }) {
  const [state, action] = useActionState<GroupState, FormData>(createGroup, {});
  const [mode, setMode] = useState<"same_place" | "anywhere">("same_place");
  const [target, setTarget] = useState("10000");
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="ชื่อกลุ่ม"><input name="name" required minLength={2} maxLength={100} placeholder="เช่น วิ่งเช้าวันเสาร์ สวนเบญจกิติ" className={inputDark} /></Field>
      <Field label="วันเวลาเริ่ม"><input name="start" type="datetime-local" required defaultValue={defaultStart} className={inputDark} /></Field>
      <input type="hidden" name="mode" value={mode} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">วิ่งยังไง</legend>
        {([["same_place", "นัดวิ่งที่เดียวกัน", "เจอกันที่จุดนัด เริ่มพร้อมกัน"], ["anywhere", "ต่างคนต่างวิ่ง", "วิ่งที่ไหนก็ได้ภายในวันนั้น แล้วมาเทียบผลกัน"]] as const).map(([k, l, d]) => (
          <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={`flex flex-col gap-0.5 rounded-2xl border-[1.5px] px-3.5 py-3 text-left ${mode === k ? "border-lime bg-lime-soft" : "border-line bg-ink-2"}`}>
            <span className={`font-semibold ${mode === k ? "text-lime" : ""}`}>{l}</span><span className="text-xs text-muted">{d}</span>
          </button>
        ))}
      </fieldset>
      <input type="hidden" name="target" value={target} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">ระยะเป้าหมาย</legend>
        <div className="flex flex-wrap gap-2">
          {([["5000", "5 กม."], ["10000", "10 กม."], ["21100", "21.1 กม."], ["", "ไม่กำหนด"]] as const).map(([v, l]) => (
            <button key={l} type="button" aria-pressed={target === v} onClick={() => setTarget(v)} className={`min-h-11 rounded-full border-[1.5px] px-4 text-sm font-semibold ${target === v ? "border-lime bg-lime-soft text-lime" : "border-line-2"}`}>{l}</button>
          ))}
        </div>
      </fieldset>
      {mode === "same_place" && <Field label="จุดนัดพบ"><input name="meeting_point" maxLength={160} placeholder="เช่น ประตู 1 สวนลุมพินี" className={inputDark} /></Field>}
      <p className="text-xs leading-relaxed text-muted">เฉพาะคนที่มีลิงก์หรือรหัสเข้ากลุ่มได้ การวิ่งกลุ่มไม่นับเข้า Leaderboard ของงานแข่ง</p>
      {state.error && <Alert tone="bad">{state.error}</Alert>}
      <Submit className="min-h-14 font-display text-lg" pendingText="กำลังสร้างกลุ่ม…">สร้างกลุ่มและรับลิงก์เชิญ</Submit>
    </form>
  );
}
