import Link from "next/link";
import { AuthForm } from "../auth-form";
import { InstallSheet } from "@/components/install-sheet";

export const metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-semibold">เข้าสู่ระบบ</h1>
      <AuthForm mode="login" next={next} />
      <div className="flex justify-between text-sm">
        <Link href="/forgot" className="text-soft underline">ลืมรหัสผ่าน</Link>
        <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-lime">สมัครสมาชิกฟรี</Link>
      </div>
      <InstallSheet compact />
    </div>
  );
}
