import { PublicHeader } from "@/components/public-header";

export const metadata = { title: "นโยบายความเป็นส่วนตัว" };

export default function Privacy() {
  return (
    <div className="theme-runner min-h-app">
      <PublicHeader />
      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-5 py-10 leading-relaxed text-soft">
        <h1 className="font-display text-3xl font-semibold text-paper">นโยบายความเป็นส่วนตัวและเงื่อนไขการใช้งาน</h1>
        <p className="rounded-xl border border-warn-dark bg-[#2a1e0b] p-3 text-sm text-[#ffd3a3]">
          ข้อความนี้เป็นร่างเริ่มต้นตามการทำงานจริงของระบบ ผู้ให้บริการควรให้ที่ปรึกษากฎหมายตรวจทานก่อนเปิดใช้งานจริงตาม PDPA
        </p>
        <h2 className="text-lg font-semibold text-paper">ข้อมูลที่เก็บ</h2>
        <ul className="list-disc pl-5">
          <li>บัญชี: อีเมล ชื่อที่แสดง และข้อมูลโปรไฟล์ที่คุณกรอกเอง (เพศ วันเกิด น้ำหนัก ส่วนสูง เป็นทางเลือก)</li>
          <li>ตำแหน่ง GPS เฉพาะช่วงที่คุณกดเริ่มบันทึกการวิ่งจนกดจบ ระบบไม่ติดตามตำแหน่งนอกเวลานั้น</li>
          <li>การสมัครกิจกรรม ผลการวิ่ง รูปที่คุณแนบ และการติดตามเพื่อน</li>
        </ul>
        <h2 className="text-lg font-semibold text-paper">ใครเห็นอะไร</h2>
        <ul className="list-disc pl-5">
          <li>ผู้จัดงานเห็นข้อมูลการสมัครและเส้นทางการวิ่งเฉพาะกิจกรรมของตัวเอง เพื่อตรวจผล</li>
          <li>คนอื่นเห็นเส้นทางที่ตัดช่วง 200 ม. แรกและสุดท้ายออก (ปิดได้ในหน้าโปรไฟล์)</li>
          <li>ปิดการแสดงชื่อบน Leaderboard ได้ ระบบจะแสดงเป็น “นักวิ่งไม่ระบุชื่อ”</li>
        </ul>
        <h2 className="text-lg font-semibold text-paper">สิทธิของคุณ</h2>
        <p>ดาวน์โหลดข้อมูลของตัวเองได้จากหน้าโปรไฟล์ แก้ไขหรือขอลบบัญชีได้ตลอดเวลา และถอนความยินยอมได้ ซึ่งจะทำให้บันทึกการวิ่งใหม่ไม่ได้</p>
        <h2 className="text-lg font-semibold text-paper">การใช้งาน</h2>
        <p>สมาชิกใช้งานฟรี ไม่มีการชำระเงินในระบบ ห้ามส่งข้อมูลการวิ่งที่ไม่ได้วิ่งจริง ผู้จัดงานมีสิทธิ์ปฏิเสธผลที่ตรวจพบว่าผิดปกติ</p>
      </main>
    </div>
  );
}
