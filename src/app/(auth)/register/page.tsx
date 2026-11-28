import Link from "next/link";
import { AuthForm } from "../auth-form";
import { InstallSheet } from "@/components/install-sheet";

export const metadata = { title: "สมัครสมาชิก" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">สมัครสมาชิก</h1>
        <p className="mt-1 text-sm text-muted">ใช้งานฟรีทุกฟีเจอร์ ไม่มีค่าใช้จ่าย</p>
      </div>
      <InstallSheet compact />
      <AuthForm mode="register" next={next} />
      <p className="text-sm text-soft">มีบัญชีแล้ว? <Link href="/login" className="text-lime">เข้าสู่ระบบ</Link></p>
    </div>
  );
}
