import { requireAdmin } from "@/lib/auth";
import { stravaConfigured } from "@/lib/config";
import { subscriptionStatus } from "@/lib/strava";
import { absoluteUrl } from "@/lib/qr";
import { StaffHead } from "@/components/staff-shell";
import { Alert, Badge } from "@/components/ui";
import { enableStravaWebhook } from "@/app/actions/admin";

export const metadata = { title: "การเชื่อมต่อ" };

export default async function Integrations({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const configured = stravaConfigured();
  const sub = configured ? await subscriptionStatus().catch(() => null) : null;
  // Shape check only (never the value): Strava IDs are digits, secrets are 40 hex characters.
  const cid = (process.env.STRAVA_CLIENT_ID ?? "").trim(), sec = (process.env.STRAVA_CLIENT_SECRET ?? "").trim();
  const idOk = /^\d+$/.test(cid), secOk = /^[0-9a-f]{40}$/i.test(sec);
  const callbackDomain = new URL(await absoluteUrl("/")).host;
  const row = "border-t border-[#eef1f6] px-5 py-4 first:border-t-0";
  return (
    <>
      <StaffHead title="การเชื่อมต่อ" sub="Strava ใช้ดึงการวิ่งจากนาฬิกาของนักวิ่ง" />
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">{sp.ok}</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      <section className="max-w-2xl overflow-hidden rounded-2xl border border-line-light bg-white">
        <div className={`${row} flex flex-wrap items-center justify-between gap-3`}>
          <div><p className="font-semibold">Strava API</p><p className="text-sm text-slate-muted">STRAVA_CLIENT_ID และ STRAVA_CLIENT_SECRET ใน Vercel</p>
            {configured && (!idOk || !secOk) && (
              <p className="mt-1 text-sm text-bad">
                {!idOk && "Client ID ต้องเป็นตัวเลขล้วน · "}
                {!secOk && `Client Secret ยาว ${sec.length} ตัว (ที่ถูกต้องยาว 40 ตัว เป็นตัวเลขและ a–f) น่าจะคัดลอกผิดช่องหรือคัดลอกตอนยังไม่กด Show`}
              </p>
            )}
          </div>
          {configured ? <Badge tone="ok">ตั้งค่าแล้ว</Badge> : <Badge tone="warn">ยังไม่ได้ตั้งค่า</Badge>}
        </div>
        <div className={`${row} flex flex-wrap items-center justify-between gap-3`}>
          <div><p className="font-semibold">ซิงก์อัตโนมัติ (Webhook)</p><p className="text-sm text-slate-muted">นักวิ่งบันทึกบนนาฬิกา › เข้า Strava › เข้า Wing ภายในไม่กี่นาที · ไม่เปิดก็ยังซิงก์ตอนนักวิ่งเปิดแอป</p></div>
          {!configured ? <Badge tone="neutral">รอตั้งค่า</Badge> : sub ? <Badge tone="ok">เปิดอยู่</Badge> : (
            <form action={enableStravaWebhook}><button className="h-10 rounded-lg bg-royal px-4 text-sm font-semibold text-white">เปิดซิงก์อัตโนมัติ</button></form>
          )}
        </div>
        <div className={row}>
          <p className="mb-2 font-semibold">ค่าที่ต้องกรอกตอนสร้างแอปใน strava.com/settings/api</p>
          <dl className="grid grid-cols-[180px_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-slate-muted">Application Name</dt><dd>Wing</dd>
            <dt className="text-slate-muted">Category</dt><dd>Data Importer</dd>
            <dt className="text-slate-muted">Website</dt><dd>{`https://${callbackDomain}`}</dd>
            <dt className="text-slate-muted">Authorization Callback Domain</dt><dd className="font-mono">{callbackDomain}</dd>
          </dl>
        </div>
      </section>
    </>
  );
}
