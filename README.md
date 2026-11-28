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

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Supabase (Postgres + PostGIS, Auth, Storage, RLS) · Mapbox GL (ไม่บังคับ) · Web Push

## หลักความปลอดภัย

- ทุกตารางเปิด Row Level Security แยกข้อมูลแต่ละ Organizer ออกจากกัน
- ระยะทางไม่เชื่อค่าจากเครื่อง: เครื่องส่งพิกัดดิบ (`ingest_gps_batch`) แล้ว Server กรองจุด (ความแม่นยำ, ความเร็ว > 8 ม./วิ, เวลาผิดลำดับ, จุดซ้ำ) และคำนวณด้วย PostGIS
- ผลปกติผ่านอัตโนมัติ ผลที่ติดธง (GPS ขาดหาย, จุดถูกตัดเกิน 20%, ไม่ผ่าน Checkpoint) รอผู้จัดตัดสิน
- Audit log บันทึกการอนุมัติ ตรวจผล และเปลี่ยนสิทธิ์ทั้งหมด
- PDPA: เก็บ consent, ผู้ใช้ดาวน์โหลดข้อมูลตัวเองได้, ซ่อน 200 ม. แรก/สุดท้ายของเส้นทางจากคนอื่น

## เริ่มใช้งาน

ดูขั้นตอนเต็มใน [SETUP.md](./SETUP.md)

```bash
npm install
cp .env.example .env.local   # ใส่ค่า Supabase
npm run dev
```

## ทดสอบ

```bash
npm test            # unit tests (GPS, health analysis, format)
npm run typecheck
npm run lint
npm run test:db     # ทดสอบฐานข้อมูลครบ flow (ต้องมี Postgres 16 + PostGIS, ตั้ง PGHOST/PGPORT)
```

`supabase/tests/scenario.sql` ทดสอบ RLS แยกองค์กร, การสมัคร (ซ้ำ/เต็ม/consent), การกรอง GPS, Checkpoint, ผลการแข่งขัน, Leaderboard, เพื่อน, นัดหมาย, กลุ่ม และการแจ้งเตือน

## ข้อจำกัดที่ควรรู้

- iPhone: เว็บบันทึก GPS ได้เฉพาะตอนเปิดหน้าจอค้างไว้ และรับแจ้งเตือนเด้งได้เมื่อเพิ่มแอปลงหน้าจอโฮมแล้วเท่านั้น
- iPhone สั่นจากเว็บไม่ได้ แจ้งทุก 1 กม. ระหว่างวิ่งจึงแสดงบนจออย่างเดียว (Android สั่นได้)
- ถ้าต้องการ GPS ตอนปิดจอหรือสั่นบน iPhone ต้องทำ Native App ซึ่ง API (RPC) ชุดเดียวกันรองรับแล้ว
