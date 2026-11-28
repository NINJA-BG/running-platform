"use client";
import { useActionState } from "react";
import { applyOrganizer, type OrgState } from "@/app/actions/org";
import { Alert, Field, inputLight } from "@/components/ui";
import { Submit } from "@/components/submit";

export function ApplyForm() {
  const [state, action] = useActionState<OrgState, FormData>(applyOrganizer, {});
  return (
    <form action={action} className="flex flex-col gap-4 rounded-2xl border border-line-light bg-white p-5">
      <Field dark={false} label="ชื่อผู้จัดงาน / ชมรม"><input name="name" required maxLength={120} className={inputLight} /></Field>
      <Field dark={false} label="ชื่อย่อ (ภาษาอังกฤษ)" hint="a-z 0-9 และ - เช่น run-bangkok-club"><input name="slug" required pattern="[a-z0-9-]{3,60}" className={inputLight} /></Field>
      <Field dark={false} label="อีเมลติดต่อ"><input name="contact_email" type="email" className={inputLight} /></Field>
      <Field dark={false} label="รายละเอียด"><textarea name="description" rows={3} maxLength={1000} className={`${inputLight} py-2`} /></Field>
      {state.error && <Alert dark={false} tone="bad">{state.error}</Alert>}
      <Submit tone="blue">ส่งใบสมัคร</Submit>
    </form>
  );
}
