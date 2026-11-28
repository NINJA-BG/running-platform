import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { EventCard, type EventCardData } from "@/components/event-card";
import { Alert, Empty } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/config";

export const metadata = { title: "กิจกรรม" };

const FILTERS = [
  ["all", "ทั้งหมด"],
  ["virtual", "Virtual Run"],
  ["onsite", "On-site"],
  ["past", "จบแล้ว"],
] as const;

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ type?: string; q?: string }> }) {
  const { type = "all", q = "" } = await searchParams;
  let events: EventCardData[] = [];
  let failed = false;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.rpc("refresh_event_statuses");
    let query = supabase
      .from("events")
      .select("id,name,event_type,competition_type,status,start_at,end_at,reg_end_at,banner_url,location_name,event_distances(label)")
      .order("start_at", { ascending: type !== "past" })
      .limit(60);
    query = type === "past" ? query.in("status", ["completed"]) : query.in("status", ["published", "registration_closed", "ongoing"]);
    if (type === "virtual" || type === "onsite") query = query.eq("event_type", type);
    if (q.trim()) query = query.ilike("name", `%${q.trim().replace(/[%_]/g, "")}%`);
    const { data, error } = await query;
    events = (data ?? []) as EventCardData[];
    failed = Boolean(error);
  }
  return (
    <div className="theme-runner min-h-dvh">
      <PublicHeader />
      <main className="mx-auto flex max-w-5xl flex-col gap-5 px-5 py-8">
        <div>
          <p className="text-sm text-muted">สมัครฟรีทุกงาน</p>
          <h1 className="font-display text-3xl font-semibold">กิจกรรม</h1>
        </div>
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
        {!isSupabaseConfigured() ? (
          <Alert tone="warn">ระบบยังไม่ได้เชื่อมต่อฐานข้อมูล <Link href="/setup" className="underline">ดูหน้าตั้งค่า</Link></Alert>
        ) : failed ? (
          <Alert tone="bad">โหลดกิจกรรมไม่ได้ ลองรีเฟรชหน้า</Alert>
        ) : events.length === 0 ? (
          <Empty title="ไม่พบกิจกรรม">{q ? "ลองค้นด้วยคำอื่น" : "ยังไม่มีกิจกรรมในหมวดนี้"}</Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{events.map((e) => <EventCard key={e.id} e={e} />)}</div>
        )}
      </main>
    </div>
  );
}
