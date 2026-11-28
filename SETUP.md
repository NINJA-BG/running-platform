# ตั้งค่าระบบให้ใช้งานจริง (Firebase + Vercel)

ใช้เวลาประมาณ 30–45 นาที ทำตามลำดับ เมื่อเสร็จแต่ละขั้นให้เปิด `/setup` บนเว็บเพื่อดูว่าเชื่อมต่อได้จริงหรือยัง (หน้านั้นลองเรียก Firebase จริงทุกครั้ง ไม่เดา)

ข้อมูลทั้งหมดเก็บใน **Firebase**: บัญชีผู้ใช้ใน Firebase Authentication, ข้อมูลระบบใน Cloud Firestore, รูปใน Cloud Storage, แจ้งเตือนเด้งผ่าน Firebase Cloud Messaging ตัวเว็บ (Next.js) deploy บน Vercel และเป็นผู้อ่าน/เขียน Firestore แต่เพียงผู้เดียว

## 0. เรื่องค่าใช้จ่าย

- **ไม่ต้องใช้ Cloud Functions** งานฝั่ง Server ทั้งหมด (ตรวจ GPS, คำนวณผล, Leaderboard, ส่งแจ้งเตือน) อยู่ในเว็บบน Vercel
- Firestore, Authentication และ Cloud Messaging ใช้ได้บนแพ็กเกจฟรี (Spark)
- **Cloud Storage (รูปโปรไฟล์ แบนเนอร์ รูปประกอบการวิ่ง) ต้องเปลี่ยนเป็นแพ็กเกจ Blaze** ซึ่งต้องผูกบัตร แต่ยังมีโควตาฟรีเท่าเดิม ถ้ายังไม่เปิด Storage ระบบใช้งานได้ครบ ยกเว้นการอัปโหลดรูป
- โควตาฟรีของ Firestore ต่อวัน: อ่าน 50,000 / เขียน 20,000 ครั้ง การวิ่ง 30 นาทีใช้ประมาณ 180 writes (ส่ง GPS ทุก 20 วินาที) จึงรองรับราว 100 รอบวิ่งต่อวันโดยไม่เสียเงิน ถ้าเปลี่ยนเป็น Blaze ให้ตั้ง **Budget alert** ใน Google Cloud Billing ไว้ด้วย

## 1. สร้างโปรเจกต์ Firebase

1. ไปที่ https://console.firebase.google.com → **Create a project** ตั้งชื่อ (Google Analytics ไม่จำเป็น)
2. **Build › Firestore Database › Create database** เลือก **Production mode** และ Location **asia-southeast1 (Singapore)** (เปลี่ยนภายหลังไม่ได้)
3. **Build › Authentication › Get started**
   - **Sign-in method**: เปิด **Email/Password** และ **Google**
   - **Settings › Authorized domains**: เพิ่มโดเมนเว็บจริง เช่น `run.example.com` และ `your-app.vercel.app`
   - (แนะนำ) **Templates**: แก้ภาษาอีเมลรีเซ็ตรหัสผ่านเป็นภาษาไทย
4. (ถ้าต้องการอัปโหลดรูป) อัปเกรดเป็น **Blaze** แล้วไปที่ **Build › Storage › Get started** เลือก location เดียวกับ Firestore

## 2. ติดตั้ง Security Rules และ Index

Rules ในโปรเจกต์นี้ **ปิดการเข้าถึงจากมือถือโดยตรงทั้งหมด** (ข้อมูลผ่าน Server ที่ตรวจสิทธิ์ทุกครั้ง) ต้อง deploy ก่อนเปิดให้คนใช้

```bash
npx firebase-tools login
npx firebase-tools use --add          # เลือกโปรเจกต์ที่สร้าง
npx firebase-tools deploy --only firestore         # rules + indexes
npx firebase-tools deploy --only storage           # ถ้าเปิด Storage แล้ว
```

ถ้าไม่สะดวกใช้ CLI: คัดลอกเนื้อหา `firestore.rules` ไปวางที่ Firestore › Rules และ `storage.rules` ที่ Storage › Rules แล้วกด Publish ส่วน Index ให้สร้างตาม `firestore.indexes.json` ใน Firestore › Indexes (หรือรอ error ใน log ของ Vercel ซึ่งจะมีลิงก์กดสร้าง index ให้)

## 3. เก็บค่าที่ต้องใช้

| ค่า | หาได้จาก |
| --- | --- |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` (+ AUTH_DOMAIN, STORAGE_BUCKET, MESSAGING_SENDER_ID) | Project settings › General › Your apps › **Add app › Web** แล้วคัดลอกจาก `firebaseConfig` · `apiKey` ไม่ต้องใส่ เซิร์ฟเวอร์อ่านจาก Firebase เอง |
| `NEXT_PUBLIC_FIREBASE_VAPID_KEY` | ไม่บังคับ ถ้าไม่ใส่ใช้กุญแจมาตรฐานของ Firebase |
| `FIREBASE_SERVICE_ACCOUNT` | Project settings › **Service accounts** › Generate new private key → ได้ไฟล์ JSON แปลงเป็นบรรทัดเดียว: `base64 -w0 key.json` (macOS: `base64 -i key.json`) |
| `CRON_SECRET` | ไม่บังคับ (GitHub Actions ยืนยันตัวด้วย OIDC token อยู่แล้ว) ใช้เมื่อเรียก cron จากบริการอื่น |
| `NEXT_PUBLIC_SITE_URL` | URL เว็บจริง |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | (ไม่บังคับ) https://account.mapbox.com › Tokens สำหรับแผนที่และวาดเส้นทาง |

> ไฟล์ service account คือกุญแจเข้าฐานข้อมูลทั้งหมด ห้าม commit ลง Git ห้ามส่งในแชท และห้ามตั้งชื่อตัวแปรขึ้นต้นด้วย `NEXT_PUBLIC_` ลบไฟล์ JSON ออกจากเครื่องหลังใส่ใน Vercel แล้ว

## 4. Deploy บน Vercel

1. https://vercel.com → **Add New › Project** → Import repo นี้ (Framework: Next.js)
2. **Settings › Environment Variables** ใส่ทุกค่าจากข้อ 3 (Production และ Preview)
3. **Deploy** ถ้าเปลี่ยนค่า `NEXT_PUBLIC_*` ทีหลังต้อง **Redeploy**
4. เปิด `https://<เว็บ>/setup` ต้องเห็น ✓ Firestore, ✓ Authentication (และ ✓ Storage ถ้าเปิดไว้)

ทดสอบบนเครื่อง: `cp .env.example .env.local` ใส่ค่าเดียวกัน แล้ว `npm install && npm run dev` (เพิ่ม `localhost` ใน Authorized domains ด้วย)

## 5. ตั้ง Admin คนแรก

1. สมัครสมาชิกบนเว็บด้วยอีเมลของผู้ดูแล
2. Firebase console › Firestore › collection **users** › เปิดเอกสารที่มีอีเมลนั้น › แก้ field `role` จาก `runner` เป็น `admin`
3. ออกจากระบบแล้วเข้าใหม่ จะเห็นเมนู Admin ในหน้า “ฉัน” Admin คนต่อไปตั้งจากหน้า Admin › ผู้ใช้ได้เลย

## 6. งานตามเวลา (เตือนนัดวิ่ง, ใกล้ปิดส่งผล, เปลี่ยนสถานะงาน)

`/api/cron` ต้องถูกเรียกทุก 5–10 นาที มี workflow ให้แล้วที่ `.github/workflows/cron.yml`

1. GitHub repo › Settings › Secrets and variables › Actions › **New repository secret** › `SITE_URL` = URL เว็บ (ไม่มี / ท้าย)
2. แท็บ Actions › scheduled-jobs › **Run workflow** เพื่อลองครั้งแรก ต้องได้ `{"ok":true,...}`

workflow ขอ token ยืนยันตัวจาก GitHub เองทุกครั้ง (OIDC) และเซิร์ฟเวอร์รับเฉพาะ token ของ repo นี้ จึงไม่ต้องตั้งรหัสลับ ถ้า fork ไปใช้ repo อื่น ให้ตั้ง `CRON_GITHUB_REPO=owner/repo` ใน Vercel

(GitHub อาจหน่วงรอบเวลาได้หลายนาทีช่วงคนใช้เยอะ ถ้าจะใช้บริการอื่นแทน เช่น cron-job.org ให้ตั้ง `CRON_SECRET` ใน Vercel แล้วส่ง header `Authorization: Bearer <CRON_SECRET>`) แม้ cron ไม่ทำงาน สถานะงานก็ยังถูกต้องเพราะระบบคำนวณตามเวลาทุกครั้งที่เปิดหน้า เพียงแต่จะไม่มีแจ้งเตือนล่วงหน้า

## 7. แจ้งเตือนเด้งบนมือถือ

- Android (Chrome): เปิดหน้า **การแจ้งเตือน** › “เปิดการแจ้งเตือน” แล้วกดอนุญาต สั่นตามที่ตั้งไว้
- iPhone (iOS 16.4 ขึ้นไป): ต้อง **เพิ่มเว็บลงหน้าจอโฮม** แล้วเปิดจากไอคอนก่อน จึงจะเปิดแจ้งเตือนได้ การสั่นเป็นไปตามการตั้งค่าเสียงของเครื่อง
- ลอง: ให้อีกบัญชีกดติดตาม ควรมีแจ้งเตือน “เริ่มติดตามคุณ” เด้งภายในไม่กี่วินาที

## 8. ทดสอบก่อนเปิดจริง

**นักวิ่ง**: สมัคร → ตั้งชื่อผู้ใช้ → สมัครงาน → วิ่งจริงข้างนอก 1–2 กม. (ลองปิดเน็ตกลางทางแล้วเปิดใหม่) → จบ → ดูสรุป เส้นทาง เพซรายกิโล → แนบรูป → สร้างภาพแชร์ PNG → ดู Leaderboard

**ผู้จัด**: สมัครผู้จัด → Admin อนุมัติ → สร้างงาน On-site → วาดเส้นทาง + Checkpoint → ส่งอนุมัติ → Admin อนุมัติ → ดูผู้สมัคร → Export CSV → ตรวจผลที่ติดธง

**ความปลอดภัย**: ใช้บัญชีนักวิ่งเปิด `/admin` และ `/org/<id ของคนอื่น>` ต้องถูกพากลับ · เปิดโปรไฟล์ที่ตั้งเป็นส่วนตัวจากบัญชีที่ไม่ใช่เพื่อน ต้องไม่เห็นการวิ่ง

## 9. หลังเปิดใช้

- สำรองข้อมูล: Firestore › **Disaster recovery** เปิด Point-in-time recovery หรือ scheduled backups (ต้องใช้ Blaze)
- ดู log ข้อผิดพลาดที่ Vercel › Logs
- เปลี่ยนเจ้าของบัญชี Admin หรือคนออก: ระงับบัญชีจากหน้า Admin › ผู้ใช้ (ระบบปิดการเข้าสู่ระบบที่ Firebase Auth ให้ด้วย)
