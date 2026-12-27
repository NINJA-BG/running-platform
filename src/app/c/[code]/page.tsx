import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireConfigured } from "@/lib/config-guard";
import { PublicHeader } from "@/components/public-header";
import { crewByCode, crewDays, crewMembership } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { km, pace } from "@/lib/format";
import { nowMs } from "@/lib/time";
import { workoutLabel } from "@/lib/sports";
import { CrewAvatar } from "@/components/crew-avatar";
import { UsersIcon } from "@/components/icons";
import { joinCrewAction } from "@/app/actions/crews";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const c = await crewByCode(code).catch(() => null);
  return { title: c ? `${c.name} · แก๊งวิ่ง` : "แก๊งวิ่ง", robots: { index: false } };
}

const when = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

// Invite link for a crew. New people sign up first and come back here to join.
export default async function CrewInvite({ params }: { params: Promise<{ code: string }> }) {
  requireConfigured();
  const { code } = await params;
  const [crew, user] = await Promise.all([crewByCode(code), getCurrentUser()]);
  if (crew && user && (await crewMembership(crew.id, user.id))) redirect(`/app/crews/${crew.id}`);
  const now = nowMs();
  const days = crew ? (await crewDays(crew.id, new Date(now).toISOString(), new Date(now + 30 * 86400e3).toISOString())).slice(0, 4) : [];
  const next = `/c/${code}`;
  return (
    <div className="theme-runner min-h-app">
      <PublicHeader />
      <main className="mx-auto flex max-w-md flex-col gap-5 px-5 py-10">
        {!crew ? <p className="text-bad-dark">ไม่พบแก๊งนี้ ลองเช็กลิงก์กับเพื่อนอีกครั้ง</p> : (
          <>
            <div className="flex flex-col items-center gap-3 text-center">
              <CrewAvatar name={crew.name} url={crew.photo_url} size={96} />
              <p className="text-sm text-muted">ชวนคุณเข้าแก๊งวิ่ง</p>
              <h1 className="font-display text-3xl font-semibold leading-tight">{crew.name}</h1>
              <p className="flex items-center gap-1.5 text-sm text-soft"><UsersIcon size={15} />{crew.members} คน · {crew.join_mode === "open" ? "จอยได้ทันที" : "หัวแก๊งต้องอนุมัติก่อน"}</p>
              {crew.description && <p className="whitespace-pre-line text-sm text-soft">{crew.description}</p>}
            </div>
            {user ? (
              <form action={joinCrewAction}>
                <input type="hidden" name="id" value={crew.id} /><input type="hidden" name="from" value={next} /><input type="hidden" name="code" value={crew.code} />
                <button className="min-h-14 w-full rounded-full bg-lime font-display text-lg font-semibold text-ink">{crew.join_mode === "open" ? "เข้าแก๊ง" : "ขอเข้าแก๊ง"}</button>
              </form>
            ) : (
              <div className="flex flex-col gap-2">
                <Link href={`/register?next=${encodeURIComponent(next)}`} className="flex min-h-14 items-center justify-center rounded-full bg-lime font-display text-lg font-semibold text-ink">สมัครสมาชิกแล้วเข้าแก๊ง</Link>
                <Link href={`/login?next=${encodeURIComponent(next)}`} className="flex min-h-12 items-center justify-center rounded-full border border-line-2 text-sm">มีบัญชีแล้ว · เข้าสู่ระบบ</Link>
              </div>
            )}
            {days.length > 0 && (
              <section aria-labelledby="d-h" className="flex flex-col gap-2">
                <h2 id="d-h" className="text-[15px] font-semibold">ตารางวิ่งที่จะถึง</h2>
                {days.map((d) => (
                  <div key={d.id} className="rounded-2xl border border-line bg-card px-4 py-3">
                    <p className="text-sm font-semibold text-lime">{when(d.start_at)} น.</p>
                    <p className="font-semibold">{d.title}</p>
                    <p className="text-xs text-muted">{[d.run_type ? workoutLabel("run", d.run_type) : null, d.target_m ? `${km(d.target_m, 1)} กม.` : null, d.target_pace ? `เพซ ${pace(d.target_pace)}` : null, d.location].filter(Boolean).join(" · ")}</p>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
