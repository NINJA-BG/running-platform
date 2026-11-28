# Running Event Management Platform

One Platform. Every Run. Every Runner.

แพลตฟอร์มจัดงานวิ่งสำหรับผู้จัดหลายราย นักวิ่งสมัครฟรี บันทึก GPS จากมือถือ ระบบคำนวณระยะและตรวจผลฝั่ง Server แล้วจัดอันดับ รองรับงาน On-site และ Virtual Run ไม่มีระบบชำระเงิน

## ทำอะไรได้

| ผู้ใช้ | ฟีเจอร์ |
| --- | --- |
| Runner | สมัครสมาชิก, ค้นหาและสมัครกิจกรรม, วิ่งบันทึก GPS (หยุดพัก/วิ่งต่อ/จบ, ทำงานตอนเน็ตหลุด), ประวัติ, สรุปการวิ่ง + วิเคราะห์สุขภาพเบื้องต้น, แนบรูป, สร้างภาพแชร์ PNG (พื้นหลังโปร่งใสได้), Leaderboard, ใบประกาศ, Achievement, วิ่งกลุ่ม, เพื่อน/ติดตาม, ปฏิทินนัดวิ่ง (.ics), หน้าเว็บสาธารณะ, แจ้งเตือนเด้ง (Web Push) |
| Organizer | สมัครผู้จัด, ทีมงาน, สร้าง/แก้กิจกรรม, ระยะ, วาดเส้นทาง + Checkpoint (Mapbox หรือ GPX), ส่งอนุมัติ, รายชื่อผู้สมัคร + Export CSV, สถานะสด, ตรวจผล Verify/Reject |
| Admin | Dashboard, อนุมัติ Organizer และกิจกรรม, จัดการผู้ใช้/สิทธิ์, ตรวจผล, หมวดหมู่, Audit log |

## เทคโนโลยี

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Firebase (Authentication, Cloud Firestore, Cloud Storage, Cloud Messaging) ผ่าน Firebase Admin SDK · Mapbox GL (ไม่บังคับ)

## หลักความปลอดภัย

- Firestore/Storage rules ปิดการเข้าถึงจากเครื่องผู้ใช้ทั้งหมด ข้อมูลทุกอย่างผ่าน Server (Next.js + Admin SDK) ซึ่งตรวจสิทธิ์ทุกคำขอ (`src/lib/db`) และแยกข้อมูลแต่ละ Organizer ออกจากกัน
- เข้าสู่ระบบด้วย Firebase Auth แล้วแลกเป็น session cookie แบบ httpOnly ที่ Server ตรวจกับ Firebase ทุกครั้ง (ตรวจการเพิกถอนด้วย)
- ระยะทางไม่เชื่อค่าจากเครื่อง: เครื่องส่งพิกัดดิบ แล้ว Server กรองจุด (ความแม่นยำ > 50 ม., ความเร็ว > 8 ม./วิ, เวลาผิดลำดับ, จุดซ้ำ, ก่อนเริ่ม/อนาคต) และคำนวณเอง (`src/lib/run-engine.ts`)
- ผลปกติผ่านอัตโนมัติ ผลที่ติดธง (GPS ขาดหาย, จุดถูกตัดเกิน 20%, ไม่ผ่าน Checkpoint) รอผู้จัดตัดสิน
- Audit log บันทึกการอนุมัติ ตรวจผล และเปลี่ยนสิทธิ์ทั้งหมด
- PDPA: เก็บ consent, ผู้ใช้ดาวน์โหลดข้อมูลตัวเองได้, ซ่อน 200 ม. แรก/สุดท้ายของเส้นทางจากคนอื่น

## เริ่มใช้งาน

ดูขั้นตอนเต็มใน [SETUP.md](./SETUP.md)

```bash
npm install
cp .env.example .env.local   # ใส่ค่า Firebase
npm run dev
```

## ทดสอบ

```bash
npm test            # unit tests + scenario test ของชั้นข้อมูลทั้งระบบ
npm run typecheck
npm run lint
```

`tests/firestore-scenario.test.ts` รันกับ Firestore จำลองในหน่วยความจำ (`tests/fake-firestore.ts`, บังคับกฎ “อ่านก่อนเขียน” ใน transaction เหมือนของจริง) ครอบคลุมการสมัคร (ซ้ำ/เต็ม/consent), การกรอง GPS, การหยุดพัก, Checkpoint, ผลการแข่งขัน, Leaderboard, ความเป็นส่วนตัว, เพื่อน, นัดหมาย, กลุ่ม, แจ้งเตือน และสิทธิ์ Admin

## ข้อจำกัดที่ควรรู้

- iPhone: เว็บบันทึก GPS ได้เฉพาะตอนเปิดหน้าจอค้างไว้ และรับแจ้งเตือนเด้งได้เมื่อเพิ่มแอปลงหน้าจอโฮมแล้วเท่านั้น
- iPhone สั่นจากเว็บไม่ได้ แจ้งทุก 1 กม. ระหว่างวิ่งจึงแสดงบนจออย่างเดียว (Android สั่นได้)
- ถ้าต้องการ GPS ตอนปิดจอหรือสั่นบน iPhone ต้องทำ Native App ซึ่งเรียก API `/api/runs` ชุดเดียวกันได้
