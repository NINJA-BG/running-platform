import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { EventCard, type EventCardData } from "@/components/event-card";
import { Alert, Empty } from "@/components/ui";
import { isFirebaseConfigured } from "@/lib/config";
import { listCommunityRuns, listEventsByStatus, listPublicEvents, refreshEventStatuses } from "@/lib/db";
import { CommunityRuns } from "@/components/community-runs";

export const metadata = { title: "กิจกรรม" };

const FILTERS = [
  ["all", "ทั้งหมด"],
  ["community", "ชวนกันวิ่ง"],
  ["virtual", "Virtual Run"],
  ["onsite", "On-site"],
  ["past", "จบแล้ว"],
] as const;

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ type?: string; q?: string }> }) {
  const { type = "all", q = "" } = await searchParams;
  let events: EventCardData[] = [];
  let community: Awaited<ReturnType<typeof listCommunityRuns>> = [];
  let failed = false;
  if (isFirebaseConfigured()) {
    try {
      await refreshEventStatuses();
      if (type === "all" || type === "community") {
        community = (await listCommunityRuns(type === "community" ? 60 : 6)).filter((c) => !q.trim() || c.title.toLowerCase().includes(q.trim().toLowerCase()));
      }
      const term = q.trim().toLowerCase();
      const rows = type === "past"
        ? (await listEventsByStatus("completed")).filter((e) => !term || e.name.toLowerCase().includes(term)).sort((a, b) => b.start_at.localeCompare(a.start_at))
        : type === "community" ? []
        : await listPublicEvents({ type: type === "virtual" || type === "onsite" ? type : undefined, q: term || undefined });
      events = rows.slice(0, 60).map((e) => ({ ...e, event_distances: e.distances.map((d) => ({ label: d.label })) })) as unknown as EventCardData[];
    } catch (err) {
      console.error(err);
      failed = true;
    }
  }
  return (
    <div className="theme-runner min-h-app">
      <PublicHeader />
      <main className="mx-auto flex max-w-5xl flex-col gap-5 px-5 py-8">
        <div>
          <p className="text-sm text-muted">สมัครฟรีทุกงาน</p>
          <h1 className="font-display text-3xl font-semibold">กิจกรรม</h1>
        </div>
        <Link href="/races" className="flex items-center justify-between rounded-2xl border border-line bg-card px-4 py-3">
          <span><span className="block font-semibold">งานวิ่งทั่วไทย</span><span className="text-sm text-muted">ปฏิทินงานวิ่งทั่วประเทศจาก PATRUNNING</span></span>
          <span className="text-lime" aria-hidden="true">›</span>
        </Link>
        <form className="flex gap-2" role="search">
          <input type="hidden" name="type" value={type} />
          <label className="sr-only" htmlFor="q">ค้นหากิจกรรม</label>
          <input id="q" name="q" defaultValue={q} placeholder="ค้นหาชื่องาน" className="min-h-11 flex-1 rounded-xl border border-line-2 bg-card px-3.5 text-paper placeholder:text-[#7a827e]" />
          <button className="rounded-xl bg-card px-4 text-sm text-soft">ค้นหา</button>
        </form>
        <nav aria-label="ตัวกรอง" className="flex flex-wrap gap-2">
          {FILTERS.map(([k, label]) => (
            <Link key={k} href={`/events?type=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`} aria-current={type === k ? "page" : undefined}
              className={`rounded-full border px-4 py-2 text-sm ${type === k ? "border-lime bg-lime-soft font-semibold text-lime" : "border-line text-muted"}`}>
              {label}
            </Link>
          ))}
        </nav>
        {!isFirebaseConfigured() ? (
          <Alert tone="warn">ระบบยังไม่ได้เชื่อมต่อฐานข้อมูล <Link href="/setup" className="underline">ดูหน้าตั้งค่า</Link></Alert>
        ) : failed ? (
          <Alert tone="bad">โหลดกิจกรรมไม่ได้ ลองรีเฟรชหน้า</Alert>
        ) : type === "community" ? (
          <CommunityRuns runs={community} full />
        ) : events.length === 0 && community.length === 0 ? (
          <Empty title="ไม่พบกิจกรรม">{q ? "ลองค้นด้วยคำอื่น" : "ยังไม่มีกิจกรรมในหมวดนี้"}</Empty>
        ) : (
          <>
            {type === "all" && <CommunityRuns runs={community} />}
            {events.length > 0 && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{events.map((e) => <EventCard key={e.id} e={e} />)}</div>}
          </>
        )}
      </main>
    </div>
  );
}
