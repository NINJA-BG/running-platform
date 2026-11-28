import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { EventCard, type EventCardData } from "@/components/event-card";
import { LinkButton, Alert, Empty } from "@/components/ui";
import { isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  let events: EventCardData[] = [];
  let loadError = false;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("events")
      .select("id,name,event_type,competition_type,status,start_at,end_at,reg_end_at,banner_url,location_name,event_distances(label)")
      .in("status", ["published", "ongoing", "registration_closed"])
      .order("start_at")
      .limit(6);
    events = (data ?? []) as EventCardData[];
    loadError = Boolean(error);
  }
  return (
    <div className="theme-runner min-h-dvh">
      <PublicHeader />
      <main className="mx-auto flex max-w-5xl flex-col gap-10 px-5 py-10">
        {!isSupabaseConfigured() && (
          <Alert tone="warn">ระบบยังไม่ได้เชื่อมต่อฐานข้อมูล <Link href="/setup" className="font-semibold underline">ดูสิ่งที่ต้องตั้งค่า</Link></Alert>
        )}
        <section className="flex flex-col gap-4">
          <h1 className="font-display text-4xl font-extrabold italic leading-tight sm:text-6xl">
            One Platform.<br />Every Run. <span className="text-lime">Every Runner.</span>
          </h1>
          <p className="max-w-xl text-soft">สมัครงานวิ่งฟรี บันทึกการวิ่งด้วย GPS จากมือถือ ดูอันดับที่ตรวจสอบแล้ว และวิ่งกับเพื่อนเป็นกลุ่ม ทั้งงาน On-site และ Virtual Run</p>
          <div className="flex flex-wrap gap-3">
            <LinkButton href="/register">สมัครสมาชิกฟรี</LinkButton>
            <LinkButton href="/events" tone="outline-dark">ดูกิจกรรม</LinkButton>
          </div>
        </section>
        <section className="flex flex-col gap-4">
          <div className="flex items-end justify-between">
            <h2 className="text-xl font-semibold">กิจกรรมที่เปิดอยู่</h2>
            <Link href="/events" className="text-sm text-lime">ดูทั้งหมด</Link>
          </div>
          {loadError ? (
            <Alert tone="bad">โหลดกิจกรรมไม่ได้ ถ้าเพิ่งติดตั้งระบบ ให้ตรวจที่ <Link href="/setup" className="underline">หน้าตั้งค่า</Link></Alert>
          ) : events.length === 0 ? (
            <Empty title="ยังไม่มีกิจกรรมที่เปิดรับ">ผู้จัดงานที่ได้รับอนุมัติจะสร้างกิจกรรมได้จากหน้าผู้จัดงาน</Empty>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{events.map((e) => <EventCard key={e.id} e={e} />)}</div>
          )}
        </section>
        <section className="grid gap-4 rounded-2xl border border-line bg-card p-6 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <h2 className="text-lg font-semibold">จัดงานวิ่งของคุณเอง</h2>
            <p className="text-sm text-soft">สมัครเป็นผู้จัดงาน สร้างกิจกรรม วาดเส้นทาง ดูรายชื่อ และตรวจผลได้ในที่เดียว ไม่มีค่าธรรมเนียม</p>
          </div>
          <LinkButton href="/org" tone="outline-dark">เริ่มเป็นผู้จัดงาน</LinkButton>
        </section>
      </main>
      <footer className="border-t border-line px-5 py-6 text-center text-xs text-muted">
        <Link href="/privacy" className="underline">นโยบายความเป็นส่วนตัว</Link>
      </footer>
    </div>
  );
}
