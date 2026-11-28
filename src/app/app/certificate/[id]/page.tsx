import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { duration, km, pace, thDate } from "@/lib/format";
import { PrintButton } from "./print-button";

export const metadata = { title: "ใบประกาศ" };

export default async function Certificate({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/app/certificate/${id}`);
  const supabase = await createClient();
  const { data: r } = await supabase.from("race_results").select("*, events(name,start_at,competition_type,organizers(name)), registrations(reg_no,event_distances(label))").eq("id", id).maybeSingle();
  if (!r || r.user_id !== user.id || r.status !== "verified" || !r.completed) notFound();
  const ev = r.events as unknown as { name: string; start_at: string; competition_type: string; organizers: { name: string } };
  const reg = r.registrations as unknown as { reg_no: string; event_distances: { label: string } };
  const { data: lb } = await supabase.rpc("get_leaderboard", { p_event: r.event_id });
  const rank = ((lb ?? []) as { user_id: string; rank: number }[]).find((x) => x.user_id === user.id)?.rank;
  return (
    <main className="flex min-h-dvh flex-col items-center gap-4 bg-[#e9ece8] px-4 py-8 print:bg-white print:p-0">
      <article className="flex aspect-[1.414] w-full max-w-3xl flex-col justify-between rounded-2xl border-[10px] border-ink bg-paper p-8 text-ink print:rounded-none sm:p-12">
        <div className="flex items-start justify-between">
          <span className="font-display text-lg font-extrabold italic">Running Platform</span>
          <span className="text-sm">{reg.reg_no}</span>
        </div>
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-sm tracking-[4px]">CERTIFICATE OF COMPLETION</p>
          <p className="text-sm">ขอมอบใบประกาศนี้ให้ไว้เพื่อแสดงว่า</p>
          <p className="font-display text-4xl font-semibold sm:text-5xl">{user.profile.display_name}</p>
          <p className="text-sm">ได้เข้าร่วมและวิ่งจบ</p>
          <p className="font-display text-2xl font-extrabold italic">{ev.name}</p>
          <p className="text-sm">{reg.event_distances.label} · {thDate(ev.start_at)}</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div><p className="text-xs">ระยะทาง</p><p className="font-display text-2xl font-semibold">{km(r.distance_m)} กม.</p></div>
          <div><p className="text-xs">{ev.competition_type === "race" ? "เวลา" : "เวลาวิ่งรวม"}</p><p className="font-display text-2xl font-semibold">{duration(r.elapsed_seconds)}</p></div>
          <div><p className="text-xs">{rank ? "อันดับ" : "เพซเฉลี่ย"}</p><p className="font-display text-2xl font-semibold">{rank ? `#${rank}` : `${pace(r.avg_pace_s)} /กม.`}</p></div>
        </div>
        <div className="flex items-end justify-between text-xs">
          <span>ผลผ่านการตรวจโดย {ev.organizers.name}</span>
          <span>รหัสตรวจสอบ {id.slice(0, 8).toUpperCase()}</span>
        </div>
      </article>
      <PrintButton />
    </main>
  );
}
