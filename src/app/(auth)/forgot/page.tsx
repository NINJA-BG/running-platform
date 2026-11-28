import { forgot } from "@/app/actions/auth";
import { AuthForm } from "../auth-form";
import { Field, inputDark } from "@/components/ui";

export const metadata = { title: "ลืมรหัสผ่าน" };

export default function ForgotPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-semibold">ลืมรหัสผ่าน</h1>
      <AuthForm action={forgot} submitLabel="ส่งลิงก์ตั้งรหัสผ่านใหม่">
        <Field label="อีเมลที่ใช้สมัคร"><input name="email" type="email" required className={inputDark} /></Field>
      </AuthForm>
    </div>
  );
}
