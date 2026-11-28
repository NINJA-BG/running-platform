# ติดตั้งและเปิดใช้งานจริง

ใช้เวลาประมาณ 30–45 นาที ทำตามลำดับ หลังทำเสร็จแต่ละขั้นเปิด `/setup` บนเว็บเพื่อตรวจสถานะจริงได้ทุกเมื่อ

## 1. สร้าง Supabase project

1. ไปที่ https://supabase.com → New project → เลือก Region **Southeast Asia (Singapore)**
2. จด **Project URL** และ **anon / publishable key** จาก Project Settings › API
3. จด **service_role key** ไว้ด้วย (ใช้ส่งแจ้งเตือนเด้ง เก็บเป็นความลับ ห้ามใส่ในโค้ดฝั่งหน้าเว็บ)

## 2. ติดตั้งฐานข้อมูล

**วิธีที่ 1: SQL Editor (ง่ายสุด)** เปิด SQL Editor แล้วรันไฟล์ทีละไฟล์ตามลำดับ

1. `supabase/migrations/20261128000001_schema.sql`
2. `supabase/migrations/20261128000002_functions.sql`
3. `supabase/migrations/20261128000003_rls.sql`
4. `supabase/migrations/20261128000004_storage_seed_cron.sql`
5. `supabase/migrations/20261128000005_public_helpers.sql`

**วิธีที่ 2: Supabase CLI**

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

ไฟล์ที่ 4 จะตั้งงานอัตโนมัติทุก 5 นาที (เปลี่ยนสถานะกิจกรรมตามเวลา และส่งเตือนนัดวิ่ง/ใกล้ปิดส่งผล) ถ้าขึ้น notice ว่าไม่มี pg_cron ให้เปิดที่ Database › Extensions › **pg_cron** แล้วรันไฟล์ที่ 4 ซ้ำ

## 3. ตั้งค่า Auth

Authentication › URL Configuration

- **Site URL**: `https://โดเมนของคุณ`
- **Redirect URLs**: เพิ่ม `https://โดเมนของคุณ/auth/callback` (และ `http://localhost:3000/auth/callback` ถ้าทดสอบในเครื่อง)

อีเมลยืนยันใช้ SMTP ของ Supabase ได้เลยตอนทดสอบ แต่ส่งได้จำนวนจำกัดต่อชั่วโมง ก่อนเปิดใช้จริงควรตั้ง SMTP ของตัวเองที่ Authentication › SMTP Settings

## 4. ตัวแปรระบบ (Environment variables)

คัดลอก `.env.example` เป็น `.env.local` (ทดสอบในเครื่อง) หรือใส่ใน Vercel › Settings › Environment Variables

| ค่า | จำเป็น | ใช้ทำอะไร |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | ใช่ | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ใช่ | anon / publishable key |
| `NEXT_PUBLIC_SITE_URL` | แนะนำ | URL จริงของเว็บ ใช้ในลิงก์อีเมล |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | ไม่ | แผนที่และการคลิกวาดเส้นทาง ถ้าไม่ใส่ จะแสดงเส้นทางแบบเส้นอย่างเดียว และผู้จัดนำเข้าเส้นทางจากไฟล์ GPX แทน |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | ไม่ | แจ้งเตือนเด้งบนมือถือ สร้างด้วย `npx web-push generate-vapid-keys` |
| `SUPABASE_SERVICE_ROLE_KEY` | ไม่ | ให้ Server ส่งแจ้งเตือนเด้ง |
| `PUSH_DISPATCH_SECRET` | ไม่ | ข้อความสุ่มยาว ๆ กันคนอื่นเรียก `/api/push/dispatch` |

ค่าที่ขึ้นต้นด้วย `NEXT_PUBLIC_` ต้อง build ใหม่หลังเปลี่ยน

## 5. Deploy บน Vercel

1. Vercel › Add New › Project › เลือก repo `running-platform`
2. ใส่ Environment variables จากข้อ 4
3. Deploy แล้วเปิด `https://โดเมนของคุณ/setup` ทุกบรรทัดที่จำเป็นต้องขึ้นว่า “ตั้งค่าแล้ว” และฐานข้อมูลต้องขึ้นว่า “เชื่อมต่อแล้ว”

## 6. ตั้ง Admin คนแรก

1. สมัครสมาชิกบนเว็บด้วยอีเมลของคุณ แล้วยืนยันอีเมล
2. ใน Supabase SQL Editor รัน

```sql
update public.users set role = 'admin' where email = 'อีเมลของคุณ';
```

3. ออกจากระบบแล้วเข้าใหม่ จะเห็นเมนู Admin ที่ `/admin` จากนั้นตั้ง Admin คนอื่นได้จากหน้า Admin › ผู้ใช้

## 7. เปิดแจ้งเตือนเด้ง (ไม่บังคับ)

แจ้งเตือนทุกอย่างจะขึ้นในหน้าแจ้งเตือนของแอปเสมอ ขั้นนี้ทำให้มัน **เด้งบนมือถือ** ด้วย

1. ใส่ค่า VAPID, `SUPABASE_SERVICE_ROLE_KEY`, `PUSH_DISPATCH_SECRET` (ข้อ 4) แล้ว deploy ใหม่
2. Supabase › Database › Webhooks › Create
   - Table: `notifications` · Events: **Insert**
   - Type: HTTP Request · Method: **POST** · URL: `https://โดเมนของคุณ/api/push/dispatch`
   - HTTP Headers: `x-dispatch-secret` = ค่าเดียวกับ `PUSH_DISPATCH_SECRET`
3. (แนะนำ) ส่งแจ้งเตือนที่ค้างช่วงเวลาเงียบ 22:00–06:00 ด้วย cron ทุก 5 นาที: เปิด extension **pg_net** แล้วรัน

```sql
select cron.schedule('push-dispatch', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://โดเมนของคุณ/api/push/dispatch',
    headers := jsonb_build_object('x-dispatch-secret', 'ค่า PUSH_DISPATCH_SECRET')
  );
$$);
```

**บน iPhone** ผู้ใช้ต้องเพิ่มแอปลงหน้าจอโฮม (Safari › แชร์ › เพิ่มไปยังหน้าจอโฮม) แล้วเปิดจากไอคอนนั้นก่อน จึงจะเปิดแจ้งเตือนได้ ในแอปมีหน้าสอนติดตั้งที่ `/app/install`

## 8. ทดสอบก่อนเปิดจริง

**อัตโนมัติ**

```bash
npm test && npm run typecheck && npm run lint
PGHOST=... PGPORT=... npm run test:db   # ต้องมี Postgres 16 + PostGIS
```

**ทดสอบ GPS ภาคสนาม** (ต้องทำด้วยมือถือจริง กลางแจ้ง)

- [ ] Android Chrome และ iPhone Safari (ติดตั้งบนหน้าจอโฮมแล้ว) วิ่ง/เดิน 1–2 กม. ระยะในสรุปต่างจากนาฬิกาวิ่งไม่เกิน ~3%
- [ ] กดหยุดพัก เดินไปอีกจุด แล้ววิ่งต่อ ระยะช่วงพักต้องไม่ถูกนับ
- [ ] เปิดโหมดเครื่องบินกลางทาง 2–3 นาที แล้วปิด แถบออฟไลน์ขึ้น และข้อมูลส่งครบเมื่อกลับมาออนไลน์
- [ ] รีเฟรชหน้าระหว่างวิ่ง กดเริ่มวิ่งอีกครั้ง ต้องต่อรอบเดิม
- [ ] ครบ 1 กม. ขึ้นแจ้งบนจอ (Android สั่น)

**UAT ตามบทบาท**

- [ ] Organizer: สมัครผู้จัด → Admin อนุมัติ → สร้างงาน On-site + วาดเส้นทาง/Checkpoint → ส่งอนุมัติ → Admin อนุมัติ
- [ ] Runner: สมัครงาน → ได้เลขสมัคร → วิ่ง → เห็นผลและอันดับ → ได้ใบประกาศ
- [ ] Organizer: เห็นผลที่ติดธง → Reject พร้อมเหตุผล → นักวิ่งได้รับแจ้งเตือน
- [ ] Organizer อีกรายมองไม่เห็นรายชื่อและผลที่รอตรวจของงานนี้
- [ ] วิ่งกลุ่ม: สร้าง → เพื่อนเข้าด้วยรหัส → วิ่ง → เห็นสรุปรายคน → บันทึกภาพ PNG
- [ ] เพื่อน: ติดตามกัน → ชวนนัดวิ่ง → เพื่อนได้รับแจ้งเตือนและกดตอบรับ

## ข้อควรทำก่อนเปิดใช้งานจริง

- ให้ที่ปรึกษากฎหมายตรวจข้อความในหน้า `/privacy` ให้ตรงตาม PDPA
- ตั้ง SMTP ของตัวเองสำหรับอีเมลยืนยัน
- เปิด Point-in-Time Recovery หรือ Backup รายวันใน Supabase (แพ็กเกจ Pro)
