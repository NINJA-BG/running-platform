import Link from "next/link";
import { login } from "@/app/actions/auth";
import { AuthForm } from "../auth-form";
import { Field, inputDark } from "@/components/ui";

export const metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-semibold">เข้าสู่ระบบ</h1>
      <AuthForm action={login} submitLabel="เข้าสู่ระบบ">
        <input type="hidden" name="next" value={next ?? "/app"} />
        <Field label="อีเมล"><input name="email" type="email" autoComplete="email" required className={inputDark} /></Field>
        <Field label="รหัสผ่าน"><input name="password" type="password" autoComplete="current-password" required className={inputDark} /></Field>
      </AuthForm>
      <div className="flex justify-between text-sm">
        <Link href="/forgot" className="text-soft underline">ลืมรหัสผ่าน</Link>
        <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-lime">สมัครสมาชิกฟรี</Link>
      </div>
    </div>
  );
}
