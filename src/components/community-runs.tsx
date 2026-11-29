import Link from "next/link";
import { km, pace } from "@/lib/format";
import { workoutLabel } from "@/lib/sports";
import { Avatar } from "@/components/ui";
import { PinIcon, RepeatIcon, UsersIcon } from "@/components/icons";

type Run = {
  shareId: string; title: string; start_at: string; location: string | null; days: number; repeat: string | null;
  run_type: string | null; target_m: number | null; target_pace: number | null; owner: { display_name: string; avatar_url: string | null } | null; going: number;
};

const when = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const REPEAT: Record<string, string> = { daily: "รายวัน", weekly: "รายสัปดาห์", monthly: "รายเดือน" };

// "ชวนกันวิ่ง": runs anyone can create and anyone can join, no approval.
export function CommunityRuns({ runs, full }: { runs: Run[]; full?: boolean }) {
  return (
    <section aria-labelledby="community-h" className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 id="community-h" className="font-display text-xl font-semibold">ชวนกันวิ่ง</h2>
          <p className="text-xs text-muted">ใครก็สร้างได้ ใครก็จอยได้ ไม่ต้องรออนุมัติ เข้าร่วมแล้วขึ้นในปฏิทินของคุณ</p>
        </div>
        <Link href="/app/calendar?new=public" className="shrink-0 rounded-full bg-lime px-3.5 py-2 text-[13px] font-semibold text-ink">+ ชวนวิ่ง</Link>
      </div>
      {runs.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-2 p-5 text-center text-sm text-muted">ยังไม่มีใครชวนวิ่งช่วงนี้ เป็นคนแรกที่ชวนได้เลย</p>
      ) : (
        <div className={full ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1"}>
          {runs.map((r) => (
            <Link key={r.shareId} href={`/plan/${r.shareId}`} className={`flex flex-col gap-2.5 rounded-2xl border border-line bg-card p-4 ${full ? "" : "w-[270px] shrink-0 snap-start"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-lime">{when(r.start_at)}</span>
                {r.days > 1 && <span className="flex items-center gap-1 rounded-full bg-lime-soft px-2 py-0.5 text-[11px] font-semibold text-lime"><RepeatIcon size={12} />{r.repeat ? REPEAT[r.repeat] : ""} · {r.days} วัน</span>}
              </div>
              <p className="line-clamp-2 font-semibold leading-snug">{r.title}</p>
              <p className="text-xs text-soft">
                {[r.run_type ? workoutLabel("run", r.run_type) : null, r.target_m ? `${km(r.target_m, 1)} กม.` : null, r.target_pace ? `เพซ ${pace(r.target_pace)}` : null].filter(Boolean).join(" · ") || "วิ่งด้วยกัน"}
              </p>
              {r.location && <p className="flex items-center gap-1 truncate text-xs text-muted"><PinIcon size={13} />{r.location}</p>}
              <div className="mt-auto flex items-center justify-between pt-1">
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted"><Avatar url={r.owner?.avatar_url ?? null} name={r.owner?.display_name ?? "นักวิ่ง"} size={22} /><span className="truncate">{r.owner?.display_name ?? "นักวิ่ง"}</span></span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-soft"><UsersIcon size={14} />{r.going} คน</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
