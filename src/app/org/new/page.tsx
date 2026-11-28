import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { ApplyForm } from "./apply-form";

export const metadata = { title: "สมัครเป็นผู้จัดงาน" };

export default async function NewOrg() {
  await requireUser("/org/new");
  return (
    <main className="theme-staff min-h-app px-5 py-10">
      <div className="mx-auto flex max-w-lg flex-col gap-5">
        <Link href="/app" className="text-sm text-royal">← กลับหน้านักวิ่ง</Link>
        <div>
          <h1 className="font-display text-3xl font-semibold text-navy">สมัครเป็นผู้จัดงาน</h1>
          <p className="mt-1 text-sm text-slate-muted">Admin จะตรวจข้อมูลก่อนอนุมัติ ระหว่างรอคุณเข้าหน้าผู้จัดงานได้ แต่สร้างกิจกรรมได้เมื่ออนุมัติแล้ว ไม่มีค่าใช้จ่าย</p>
        </div>
        <ApplyForm />
      </div>
    </main>
  );
}
