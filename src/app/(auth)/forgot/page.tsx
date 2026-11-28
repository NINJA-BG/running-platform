import { AuthForm } from "../auth-form";

export const metadata = { title: "ลืมรหัสผ่าน" };

export default function ForgotPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-semibold">ลืมรหัสผ่าน</h1>
      <AuthForm mode="forgot" />
      <p className="text-xs leading-relaxed text-muted">ลิงก์ในอีเมลจะพาไปหน้าตั้งรหัสผ่านใหม่ของ Firebase เมื่อตั้งเสร็จให้กลับมาเข้าสู่ระบบที่นี่</p>
    </div>
  );
}
