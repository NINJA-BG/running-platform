import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { Alert, Empty } from "@/components/ui";
import { isFirebaseConfigured } from "@/lib/config";
import { getCurrentUser } from "@/lib/auth";
import { isNewRace, isRaceClosed, listRaces, raceSyncInfo, type RaceFilter } from "@/lib/db";
import { RaceFee } from "@/components/race-fee";
import { syncRacesNow } from "@/app/actions/admin";
import { kickScheduler } from "@/lib/scheduler";
import { nowMs } from "@/lib/time";

export const metadata = { title: "งานวิ่งทั่วไทย" };

const DIST = [["", "ทุกระยะ"], ["free", "วิ่งฟรี"], ["5k", "5K"], ["10k", "10K"], ["half", "ฮาล์ฟ"], ["full", "มาราธอน"], ["ultra", "อัลตร้า"], ["trail", "เทรล"], ["virtual", "Virtual"]] as const;
const TH_MONTH = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });
const TH_DAY = new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
const TH_SHORT = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
const day = (d: string) => TH_DAY.format(new Date(d + "T00:00:00Z"));

export default async function RacesPage({ searchParams }: { searchParams: Promise<{ month?: string; province?: string; distance?: string; q?: string; new?: string; closed?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  kickScheduler();
  const f: RaceFilter = {
    month: /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month : undefined,
    province: sp.province || undefined,
    distance: DIST.some(([k]) => k && k === sp.distance) ? (sp.distance as RaceFilter["distance"]) : undefined,
    q: sp.q?.slice(0, 80) || undefined,
    fresh: sp.new === "1",
    closed: sp.closed === "1",
  };
  const now = nowMs();
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(now + 7 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + i); return d.toISOString().slice(0, 7); });
  let data: Awaited<ReturnType<typeof listRaces>> | null = null;
  let info: Awaited<ReturnType<typeof raceSyncInfo>> = null;
  let failed = false;
  const user = isFirebaseConfigured() ? await getCurrentUser().catch(() => null) : null;
  if (isFirebaseConfigured()) {
    try { [data, info] = await Promise.all([listRaces(f, now), raceSyncInfo()]); } catch (e) { console.error(e); failed = true; }
  }
  const free = (data?.races ?? []).filter((r) => r.is_free).slice(0, 5);
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { month: f.month, province: f.province, distance: f.distance, q: f.q, new: f.fresh ? "1" : undefined, closed: f.closed ? "1" : undefined, ...patch };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/races?${s}` : "/races";
  };
  return (
    <div className="theme-runner min-h-app">
      <PublicHeader />
      <main className="mx-auto flex max-w-5xl flex-col gap-5 px-5 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted">ปฏิทินงานวิ่งทั่วประเทศ · ข้อมูลจาก <a href="https://patrunning.com/" target="_blank" rel="noopener" className="text-lime underline-offset-2 hover:underline">PATRUNNING.COM</a></p>
            <h1 className="font-display text-3xl font-semibold">งานวิ่งทั่วไทย</h1>
          </div>
          <Link href="/events" className="text-sm text-muted">กิจกรรมใน Wing ›</Link>
        </div>
        {sp.ok && <Alert tone="ok">{sp.ok}</Alert>}
        {sp.error && <Alert tone="bad">{sp.error}</Alert>}

        <form className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]" role="search">
          {f.distance && <input type="hidden" name="distance" value={f.distance} />}
          {f.fresh && <input type="hidden" name="new" value="1" />}
          <label className="sr-only" htmlFor="q">ค้นหางานวิ่ง</label>
          <input id="q" name="q" defaultValue={f.q} placeholder="ชื่องาน สถานที่ ผู้จัด" className="min-h-11 rounded-xl border border-line-2 bg-card px-3.5 text-paper placeholder:text-[#7a827e]" />
          <label className="sr-only" htmlFor="month">เดือน</label>
          <select id="month" name="month" defaultValue={f.month ?? ""} className="min-h-11 rounded-xl border border-line-2 bg-card px-3 text-paper">
            <option value="">ทุกเดือน</option>
            {months.map((m) => <option key={m} value={m}>{TH_MONTH.format(new Date(m + "-01T00:00:00Z"))}</option>)}
          </select>
          <label className="sr-only" htmlFor="province">จังหวัด</label>
          <select id="province" name="province" defaultValue={f.province ?? ""} className="min-h-11 rounded-xl border border-line-2 bg-card px-3 text-paper">
            <option value="">ทุกจังหวัด</option>
            {(data?.provinces ?? []).map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
          </select>
          <button className="min-h-11 rounded-xl bg-lime px-5 text-sm font-semibold text-ink">ค้นหา</button>
        </form>
        <nav aria-label="ระยะ" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
          <Link href={qs({ new: f.fresh ? undefined : "1" })} aria-current={f.fresh ? "page" : undefined}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm ${f.fresh ? "border-lime bg-lime font-semibold text-ink" : "border-lime text-lime"}`}>มาใหม่{data?.freshCount ? ` ${data.freshCount}` : ""}</Link>
          {DIST.map(([k, label]) => (
            <Link key={k || "all"} href={qs({ distance: k || undefined })} aria-current={(f.distance ?? "") === k ? "page" : undefined}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm ${(f.distance ?? "") === k ? "border-lime bg-lime-soft font-semibold text-lime" : k === "free" ? "border-lime/60 font-semibold text-lime" : "border-line text-muted"}`}>{label}</Link>
          ))}
        </nav>

        {!isFirebaseConfigured() ? <Alert tone="warn">ระบบยังไม่ได้ตั้งค่าฐานข้อมูล</Alert>
          : failed ? <Alert tone="bad">โหลดรายการงานวิ่งไม่ได้ตอนนี้</Alert>
          : !data || data.total === 0 ? (
            <Empty title={f.fresh ? "ยังไม่มีงานใหม่ใน 7 วันนี้" : info?.at ? "ไม่พบงานที่ตรงกับตัวกรอง" : "กำลังเตรียมปฏิทินงานวิ่ง"}>{f.fresh ? "พองานใหม่เข้ามา ระบบจะแจ้งเตือนและขึ้นป้าย \"ใหม่\" ให้" : info?.at ? "ลองเปลี่ยนเดือน จังหวัด หรือระยะ" : "ระบบจะดึงงานวิ่งจาก PATRUNNING ให้อัตโนมัติ ลองเปิดหน้านี้อีกครั้งในอีกสักครู่"}</Empty>
          ) : (
            <>
              <p className="text-sm text-muted">{data.total} งาน{data.total > data.races.length ? ` · แสดง ${data.races.length} งานแรก` : ""}{data.closedCount > 0 && (f.closed
                ? <> · <Link href={qs({ closed: undefined })} className="text-lime">ซ่อนงานที่ปิดรับแล้ว</Link></>
                : <> · ซ่อนงานที่ปิดรับสมัครแล้ว {data.closedCount} งาน <Link href={qs({ closed: "1" })} className="text-lime">แสดง</Link></>)}</p>
              {!f.distance && !f.fresh && !f.q && free.length > 0 && (
                <section aria-labelledby="free-h" className="flex flex-col gap-2 rounded-2xl border border-lime/40 bg-lime-soft p-4">
                  <div className="flex items-center justify-between"><h2 id="free-h" className="font-semibold text-lime">วิ่งฟรี ไม่มีค่าสมัคร</h2><Link href={qs({ distance: "free" })} className="text-sm text-lime">ดูทั้งหมด ›</Link></div>
                  <ul className="flex flex-col divide-y divide-line">
                    {free.map((r) => (
                      <li key={r.id}><a href={r.url} target="_blank" rel="noopener" className="flex min-h-12 items-center gap-3 py-2">
                        <span className="w-16 shrink-0 text-xs font-semibold text-lime">{TH_SHORT.format(new Date(r.start_date + "T00:00:00Z"))}</span>
                        <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-medium">{r.title}</span><span className="line-clamp-1 text-xs text-muted">{r.is_virtual ? "Virtual Run" : r.province ?? r.venue ?? ""}</span></span>
                        <span className="text-muted">↗</span>
                      </a></li>
                    ))}
                  </ul>
                </section>
              )}
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.races.map((r) => (
                  <li key={r.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-card">
                    <a href={r.url} target="_blank" rel="noopener" className="relative block aspect-[16/9] bg-ink-2">
                      {r.image
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={r.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
                        : <span className="absolute inset-0 flex items-center justify-center text-sm text-muted">ไม่มีรูป</span>}
                      {isNewRace(r, now) && <span className="absolute right-2 top-2 rounded-lg bg-lime px-2 py-1 text-xs font-bold text-ink">ใหม่</span>}
                      <span className="absolute left-2 top-2 rounded-lg bg-ink/85 px-2 py-1 text-xs font-semibold text-lime">{day(r.start_date)}{r.end_date !== r.start_date ? ` – ${day(r.end_date)}` : ""}</span>
                    </a>
                    <div className="flex flex-1 flex-col gap-1.5 p-4">
                      <h2 className="line-clamp-2 font-semibold leading-snug">{r.title}</h2>
                      <p className="line-clamp-1 text-sm text-muted">{r.is_virtual ? "Virtual Run · วิ่งที่ไหนก็ได้" : [r.venue, r.province].filter(Boolean).join(" · ") || "-"}</p>
                      {(r.distances || r.distances_km.length > 0) && <p className="line-clamp-1 text-sm">{r.distances_km.length ? r.distances_km.map((k) => `${k} กม.`).join(" · ") : r.distances}</p>}
                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                        <RaceFee free={r.is_free} price={r.min_price} />
                        {r.is_trail && <span className="rounded-full border border-line-2 px-2.5 py-1 text-xs">เทรล</span>}
                        {isRaceClosed(r, now) ? <span className="rounded-full bg-[#3a1d1d] px-2.5 py-1 text-xs font-semibold text-[#ff8a8a]">ปิดรับสมัครแล้ว</span>
                          : r.reg_status && <span className="rounded-full border border-line-2 px-2.5 py-1 text-xs text-muted">{r.reg_status === "open" ? (r.reg_close ? `รับสมัครถึง ${day(r.reg_close.slice(0, 10))}` : "เปิดรับสมัคร") : r.reg_status === "soon" ? "ใกล้เปิดรับ" : r.reg_status}</span>}
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2">
                        <a href={r.url} target="_blank" rel="noopener" className="flex min-h-10 items-center justify-center rounded-xl border border-line-2 text-sm">รายละเอียด ↗</a>
                        {r.register_url
                          ? <a href={r.register_url} target="_blank" rel="noopener nofollow" className="flex min-h-10 items-center justify-center rounded-xl bg-lime text-sm font-semibold text-ink">สมัคร ↗</a>
                          : <span className="flex min-h-10 items-center justify-center rounded-xl bg-ink-2 text-xs text-muted">ดูวิธีสมัครในรายละเอียด</span>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

        <footer className="flex flex-col gap-2 border-t border-line pt-4 text-xs text-muted">
          <p>ข้อมูลงานวิ่งจาก <a href="https://patrunning.com/" target="_blank" rel="noopener" className="underline">PATRUNNING.COM</a> ผู้จัดอาจเปลี่ยนวัน ค่าสมัคร หรือกำหนดปิดรับ ตรวจกับผู้จัดก่อนสมัคร{info?.at ? ` · อัปเดตล่าสุด ${new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(info.at))}` : ""}</p>
          {user && <p><Link href="/app/notifications?tab=settings" className="text-lime">เปิดแจ้งเตือนเมื่อมีงานวิ่งใหม่ ›</Link></p>}
          {user?.role === "admin" && (
            <form action={syncRacesNow}><button className="rounded-lg border border-line-2 px-3 py-1.5 text-xs">ซิงก์จาก PATRUNNING ตอนนี้</button></form>
          )}
        </footer>
      </main>
    </div>
  );
}
