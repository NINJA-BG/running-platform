import Link from "next/link";
import { configChecklist, isFirebaseConfigured } from "@/lib/config";
import { db, adminAuth, bucket, hasCloudStorage } from "@/lib/firebase/admin";
import { connection } from "next/server";

export const metadata = { title: "ตั้งค่าระบบ" };

type Check = { name: string; ok: boolean; detail: string };

// Real round trips to Firebase: nothing is reported as connected unless the call succeeded.
async function checks(): Promise<Check[]> {
  if (!isFirebaseConfigured()) return [{ name: "Firebase", ok: false, detail: "ยังไม่ได้ใส่ค่า Firebase ครบ จึงยังไม่ได้ลองเชื่อมต่อ" }];
  const out: Check[] = [];
  try {
    await db().collection("categories").limit(1).get();
    out.push({ name: "Firestore", ok: true, detail: "อ่านข้อมูลจาก Firestore ได้" });
  } catch (e) {
    const m = (e as Error).message;
    out.push({ name: "Firestore", ok: false, detail: /NOT_FOUND|database .* does not exist/i.test(m) ? "ยังไม่ได้สร้าง Firestore Database ในโปรเจกต์" : `เชื่อมต่อไม่สำเร็จ: ${m}` });
  }
  try {
    await adminAuth().listUsers(1);
    out.push({ name: "Authentication", ok: true, detail: "Service account ใช้ Firebase Auth ได้" });
  } catch (e) {
    out.push({ name: "Authentication", ok: false, detail: `ใช้งานไม่ได้: ${(e as Error).message}` });
  }
  if (hasCloudStorage()) {
    try {
      const [exists] = await bucket().exists();
      out.push({ name: "Storage", ok: exists, detail: exists ? "เก็บรูปใน Cloud Storage" : "ไม่พบ bucket: เปิด Storage ใน Firebase console (ต้องใช้แพ็กเกจ Blaze)" });
    } catch (e) {
      out.push({ name: "Storage", ok: false, detail: `ใช้งานไม่ได้: ${(e as Error).message}` });
    }
  } else {
    out.push({ name: "รูปภาพ", ok: out[0]?.ok ?? false, detail: "เก็บรูปใน Firestore (ไม่ต้องใช้แพ็กเกจ Blaze) รูปละไม่เกิน 900 KB ระบบย่อให้อัตโนมัติ" });
  }
  return out;
}

export default async function SetupPage() {
  await connection();
  const items = configChecklist();
  const results = await checks();
  const allOk = results.every((r) => r.ok);
  return (
    <main className="theme-staff min-h-dvh">
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-5 py-10">
        <div>
          <Link href="/" className="text-sm text-royal">← หน้าแรก</Link>
          <h1 className="mt-2 font-display text-3xl font-semibold text-navy">สถานะการตั้งค่าระบบ</h1>
          <p className="mt-1 text-slate-muted">หน้านี้ตรวจค่าจริงจากเซิร์ฟเวอร์ทุกครั้งที่เปิด ไม่แสดงค่าลับ บอกแค่ว่ามีหรือไม่มี วิธีตั้งค่าทีละขั้นอยู่ในไฟล์ SETUP.md ของโปรเจกต์</p>
        </div>
        <section className={`flex flex-col gap-2 rounded-2xl border p-5 ${allOk ? "border-[#86efac] bg-[#f0fdf4]" : "border-[#fcd34d] bg-[#fffbeb]"}`}>
          <h2 className="font-semibold">{allOk ? "Firebase: เชื่อมต่อครบแล้ว" : "Firebase: ยังใช้งานไม่ครบ"}</h2>
          {results.map((r) => (
            <p key={r.name} className="text-sm"><b className={r.ok ? "text-ok" : "text-bad"}>{r.ok ? "✓" : "✗"} {r.name}</b> · {r.detail}</p>
          ))}
        </section>
        <section className="overflow-hidden rounded-2xl border border-line-light bg-white">
          <table className="w-full text-sm">
            <thead className="bg-bg-light text-left text-xs text-slate-muted">
              <tr><th className="px-4 py-2.5 font-medium">ค่า</th><th className="px-4 py-2.5 font-medium">สถานะ</th><th className="hidden px-4 py-2.5 font-medium sm:table-cell">ใช้ทำอะไร / หาได้จากไหน</th></tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.key} className="border-t border-line-light align-top">
                  <td className="px-4 py-3"><div className="font-medium">{i.label}</div><code className="text-xs text-slate-muted">{i.key}</code></td>
                  <td className="px-4 py-3">
                    {i.present ? <span className="font-semibold text-ok">ตั้งค่าแล้ว</span> : <span className={`font-semibold ${i.required ? "text-bad" : "text-warn"}`}>{i.required ? "ยังไม่ได้ตั้ง (จำเป็น)" : "ยังไม่ได้ตั้ง"}</span>}
                  </td>
                  <td className="hidden px-4 py-3 text-slate-muted sm:table-cell">{i.purpose}<br /><span className="text-xs">{i.where}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <p className="text-sm text-slate-muted">ค่าที่ขึ้นต้นด้วย NEXT_PUBLIC_ ต้อง build ใหม่หลังเปลี่ยน (เช่น Redeploy บน Vercel)</p>
      </div>
    </main>
  );
}
