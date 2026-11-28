import { PageHead } from "@/components/page-head";
import { InstallSteps } from "./steps";

export const metadata = { title: "ติดตั้งบนหน้าจอโฮม" };

export default function Install() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-8">
      <PageHead title="ติดตั้งแอปบนหน้าจอโฮม" back="/app/notifications" />
      <div className="flex flex-col gap-4 px-5">
        <p className="font-display text-2xl font-extrabold italic leading-tight">ใช้เหมือนแอป ไม่ต้องโหลดจาก Store</p>
        <ul className="flex flex-col gap-2 text-sm">
          <li><span className="text-lime">✓</span> รับแจ้งเตือนเด้งได้ แม้ไม่ได้เปิดแอป</li>
          <li><span className="text-lime">✓</span> เปิดเต็มจอ ไม่มีแถบเบราว์เซอร์</li>
          <li><span className="text-lime">✓</span> กันหน้าจอดับระหว่างวิ่ง (iPhone ต้อง iOS 18.4 ขึ้นไป)</li>
        </ul>
        <InstallSteps />
      </div>
    </main>
  );
}
