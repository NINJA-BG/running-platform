import Link from "next/link";
import { register } from "@/app/actions/auth";
import { AuthForm } from "../auth-form";
import { Field, inputDark } from "@/components/ui";

export const metadata = { title: "สมัครสมาชิก" };

export default function RegisterPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">สมัครสมาชิก</h1>
        <p className="mt-1 text-sm text-muted">ใช้งานฟรีทุกฟีเจอร์ ไม่มีค่าใช้จ่าย</p>
      </div>
      <AuthForm action={register} submitLabel="สมัครสมาชิก">
        <Field label="ชื่อที่จะแสดง"><input name="display_name" required maxLength={80} autoComplete="nickname" className={inputDark} /></Field>
        <Field label="อีเมล"><input name="email" type="email" autoComplete="email" required className={inputDark} /></Field>
        <Field label="รหัสผ่าน" hint="อย่างน้อย 8 ตัวอักษร"><input name="password" type="password" minLength={8} autoComplete="new-password" required className={inputDark} /></Field>
        <label className="flex items-start gap-3 text-sm leading-relaxed text-soft">
          <input type="checkbox" name="accept" required className="mt-1 size-5 accent-lime" />
          <span>ยอมรับ<Link href="/privacy" className="text-lime underline">เงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว</Link> รวมถึงการเก็บข้อมูลตำแหน่งขณะบันทึกการวิ่ง</span>
        </label>
      </AuthForm>
      <p className="text-sm text-soft">มีบัญชีแล้ว? <Link href="/login" className="text-lime">เข้าสู่ระบบ</Link></p>
    </div>
  );
}
