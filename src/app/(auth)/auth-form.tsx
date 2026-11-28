"use client";
import { useActionState } from "react";
import type { FormState } from "@/app/actions/auth";
import { Alert } from "@/components/ui";
import { Submit } from "@/components/submit";

export function AuthForm({
  action,
  submitLabel,
  children,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  submitLabel: string;
  children: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-4">
      {children}
      {state.error && <Alert tone="bad">{state.error}</Alert>}
      {state.ok && <Alert tone="ok">{state.ok}</Alert>}
      <Submit className="min-h-13 text-base" pendingText="กำลังดำเนินการ…">{submitLabel}</Submit>
    </form>
  );
}
