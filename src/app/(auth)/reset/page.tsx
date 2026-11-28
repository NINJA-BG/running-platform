import { resetPassword } from "@/app/actions/auth";
import { AuthForm } from "../auth-form";
import { Field, inputDark } from "@/components/ui";

export const metadata = { title: "ตั้งรหัสผ่านใหม่" };

export default function ResetPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-semibold">ตั้งรหัสผ่านใหม่</h1>
      <AuthForm action={resetPassword} submitLabel="บันทึกรหัสผ่าน">
        <Field label="รหัสผ่านใหม่" hint="อย่างน้อย 8 ตัวอักษร"><input name="password" type="password" minLength={8} required autoComplete="new-password" className={inputDark} /></Field>
      </AuthForm>
    </div>
  );
}
