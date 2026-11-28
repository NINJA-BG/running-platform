import { requireConfigured } from "@/lib/config-guard";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicHeader } from "@/components/public-header";
import { Avatar, Empty } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { duration, km, pace } from "@/lib/format";

type Row = { rank: number; user_id: string; display_name: string; avatar_url: string | null; gender: string | null; age_group: string; distance_label: string; distance_m: number; elapsed_seconds: number | null; avg_pace_s: number | null };

const AGES = ["18–29", "30–39", "40–49", "50–59", "60+"];

export default async function Leaderboard({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ d?: string; g?: string; a?: string }> }) {
  requireConfigured();
  const { id } = await params;
  const { d, g, a } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const user = await getCurrentUser();
  const { data: e } = await supabase.from("events").select("id,name,competition_type,event_distances(id,label,sort,distance_m)").eq("id", id).maybeSingle();
  if (!e) notFound();
  const dists = [...(e.event_distances ?? [])].sort((x, y) => x.sort - y.sort || x.distance_m - y.distance_m);
  const distance = d && dists.some((x) => x.id === d) ? d : dists.length > 1 ? dists[0].id : null;
  const { data } = await supabase.rpc("get_leaderboard", {
    p_event: id,
    p_distance: distance,
    p_gender: g === "male" || g === "female" ? g : null,
    p_age_group: a && AGES.includes(a) ? a : null,
  });
  const rows = (data ?? []) as Row[];
  const mine = user ? rows.find((r) => r.user_id === user.id) : undefined;
  const isDistance = e.competition_type === "distance";
  const link = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const cur = { d: distance, g: g ?? null, a: a ?? null, ...patch };
    Object.entries(cur).forEach(([k, v]) => v && p.set(k, v));
    return `/events/${id}/leaderboard?${p}`;
  };
  const chip = (on: boolean) => `rounded-full border px-3.5 py-1.5 text-sm ${on ? "border-lime bg-lime-soft font-semibold text-lime" : "border-line text-muted"}`;

  return (
    <div className="theme-runner min-h-dvh">
      <PublicHeader />
      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-5 py-8">
        <div>
          <p className="text-xs text-muted">Leaderboard · {isDistance ? "เรียงตามระยะสะสม" : "เรียงตามเวลา"} · เฉพาะผลที่ผ่านการตรวจ</p>
          <h1 className="font-display text-2xl font-semibold"><Link href={`/events/${id}`}>{e.name}</Link></h1>
        </div>
        {dists.length > 1 && (
          <nav aria-label="ระยะ" className="flex flex-wrap gap-2">
            {dists.map((x) => <Link key={x.id} href={link({ d: x.id })} className={chip(distance === x.id)} aria-current={distance === x.id ? "page" : undefined}>{x.label}</Link>)}
          </nav>
        )}
        <nav aria-label="เพศ" className="flex flex-wrap gap-2">
          <Link href={link({ g: null })} className={chip(!g)}>ทุกเพศ</Link>
          <Link href={link({ g: "male" })} className={chip(g === "male")}>ชาย</Link>
          <Link href={link({ g: "female" })} className={chip(g === "female")}>หญิง</Link>
        </nav>
        <nav aria-label="กลุ่มอายุ" className="flex flex-wrap gap-2">
          <Link href={link({ a: null })} className={chip(!a)}>ทุกอายุ</Link>
          {AGES.map((x) => <Link key={x} href={link({ a: x })} className={chip(a === x)}>{x}</Link>)}
        </nav>
        {mine && (
          <section aria-label="อันดับของคุณ" className="flex items-center gap-3 rounded-2xl border-[1.5px] border-lime bg-lime-soft p-3.5">
            <span className="min-w-12 font-display text-3xl font-bold text-lime">#{mine.rank}</span>
            <div className="flex-1"><p className="font-semibold">อันดับของคุณ</p><p className="text-xs text-soft">จาก {rows.length} คนในตัวกรองนี้</p></div>
            <div className="text-right">
              <p className="font-display text-xl font-semibold">{isDistance ? `${km(mine.distance_m)} กม.` : duration(mine.elapsed_seconds)}</p>
              <p className="text-xs text-soft">{pace(mine.avg_pace_s)} /กม.</p>
            </div>
          </section>
        )}
        {rows.length === 0 ? (
          <Empty title="ยังไม่มีผลที่ผ่านการตรวจ">อันดับจะขึ้นเมื่อนักวิ่งจบการวิ่งและผลผ่านการตรวจ</Empty>
        ) : (
          <ol className="flex flex-col">
            <li className="grid grid-cols-[40px_1fr_70px_72px] gap-2 px-1 pb-2 text-xs text-muted"><span>อันดับ</span><span>นักวิ่ง</span><span className="text-right">เพซ</span><span className="text-right">{isDistance ? "ระยะ" : "เวลา"}</span></li>
            {rows.map((r) => (
              <li key={r.user_id} className={`grid grid-cols-[40px_1fr_70px_72px] items-center gap-2 border-b border-[#1c2021] px-1 py-2.5 ${r.user_id === user?.id ? "bg-lime-soft" : ""}`}>
                <span className={`font-display text-lg font-semibold ${r.rank === 1 ? "text-lime" : r.rank <= 3 ? "text-paper" : "text-muted"}`}>{r.rank}</span>
                <span className="flex min-w-0 items-center gap-2.5">
                  <Avatar url={r.avatar_url} name={r.display_name} size={32} />
                  <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-medium">{r.display_name}</span><span className="text-[11px] text-muted">{r.gender === "male" ? "ชาย" : r.gender === "female" ? "หญิง" : ""} {r.age_group} · {r.distance_label}</span></span>
                </span>
                <span className="text-right text-[13px] text-soft">{pace(r.avg_pace_s)}</span>
                <span className="text-right font-display font-medium tabular">{isDistance ? km(r.distance_m) : duration(r.elapsed_seconds)}</span>
              </li>
            ))}
          </ol>
        )}
      </main>
    </div>
  );
}
