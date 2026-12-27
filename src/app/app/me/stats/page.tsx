import { requireUser } from "@/lib/auth";
import { runnerStats, userAchievements } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { Stat } from "@/components/ui";
import { duration, km, pace, thDate } from "@/lib/format";

export const metadata = { title: "สถิติและเหรียญ" };

export default async function Stats() {
  const user = await requireUser("/app/me/stats");
  const [s, ach] = await Promise.all([runnerStats(user.id), userAchievements(user.id)]);
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-8">
      <PageHead title="สถิติและเหรียญ" back="/app/me" />
      <div className="flex flex-col gap-4 px-5">
        <section aria-label="สถิติรวม" className="grid grid-cols-2 gap-2.5">
          <Stat label="กิจกรรมที่เข้าร่วม" value={s.events} />
          <Stat label="ระยะรวม" value={km(s.distance_m, 1)} unit="กม." />
          <Stat label="เวลาวิ่งรวม" value={duration(s.moving_seconds)} />
          <Stat label="เพซเฉลี่ย" value={pace(s.distance_m ? s.moving_seconds / (s.distance_m / 1000) : null)} unit="/กม." />
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Achievement</h2>
          <div className="grid grid-cols-4 gap-2">
            {ach.map((a) => {
              const got = a.earned_at;
              return (
                <div key={a.code} title={`${a.name} · ${got ? `ได้เมื่อ ${thDate(got)}` : a.description}`} className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-card px-1 py-2.5 text-center">
                  <span aria-hidden="true" className={`flex size-10 items-center justify-center rounded-full font-display text-[13px] font-bold ${got ? "bg-lime text-ink" : "bg-line text-[#7a827e]"}`}>{a.short_label}</span>
                  <span className={`text-[11px] leading-tight ${got ? "" : "text-muted"}`}>{a.name}</span>
                  <span className="sr-only">{got ? `ได้แล้ว ${thDate(got)}` : `ยังไม่ได้: ${a.description}`}</span>
                </div>
              );
            })}
          </div>
        </section>

      </div>
    </main>
  );
}
