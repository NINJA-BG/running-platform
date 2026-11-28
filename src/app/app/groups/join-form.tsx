"use client";
import { useActionState } from "react";
import { joinGroup, type GroupState } from "@/app/actions/social";
import { Alert, inputDark } from "@/components/ui";
import { Submit } from "@/components/submit";

export function JoinByCode({ defaultCode = "", hideInput = false }: { defaultCode?: string; hideInput?: boolean }) {
  const [state, action] = useActionState<GroupState, FormData>(joinGroup, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      {hideInput ? <input type="hidden" name="code" value={defaultCode} /> : (
        <label className="flex flex-col gap-1.5 text-sm font-medium">รหัสกลุ่ม
          <input name="code" defaultValue={defaultCode} maxLength={4} required autoCapitalize="characters" placeholder="เช่น 7Q4K" className={`${inputDark} min-h-16 font-display text-3xl uppercase tracking-[8px]`} />
        </label>
      )}
      {state.error && <Alert tone="bad">{state.error}</Alert>}
      <Submit className="min-h-14 font-display text-lg" pendingText="กำลังเข้าร่วม…">เข้าร่วมกลุ่ม</Submit>
    </form>
  );
}
