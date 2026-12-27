import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { count, col, C, myCrews, myResults, runnerStats } from "@/lib/db";
import { Avatar } from "@/components/ui";
import { MenuGroup, MenuRow } from "@/components/menu-list";
import { BellIcon, CalendarMonthIcon, ChartIcon, DownloadIcon, FlagIcon, GlobeIcon, LinkIcon, LockIcon, LogoutIcon, MedalIcon, ShieldIcon, TicketIcon, UserCircleIcon, UsersIcon, WatchIcon } from "@/components/icons";
import { km } from "@/lib/format";
import { getLink } from "@/lib/strava";

export const metadata = { title: "ฉัน" };

export default async function Me({ searchParams }: { searchParams: Promise<{ strava?: string }> }) {
  const sp = await searchParams;
  // Strava sends people back here: its status lives on the connections page now.
  if (sp.strava) redirect(`/app/me/connections?strava=${encodeURIComponent(sp.strava)}`);
  const user = await requireUser("/app/me");
  const p = user.profile;
  const [s, results, followers, following, strava, crews] = await Promise.all([
    runnerStats(user.id),
    myResults(user.id),
    count(col(C.follows).where("followee_id", "==", user.id)),
    count(col(C.follows).where("follower_id", "==", user.id)),
    getLink(user.id),
    myCrews(user.id),
  ]);
  const certs = results.filter((r) => r.completed && r.status === "verified").length;
  const publicOn = [p.is_public, p.show_on_leaderboard].filter(Boolean).length;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-5 pb-10">
      <header className="px-5 pb-1 pt-6 text-center">
        <h1 className="font-display text-xl font-semibold">ฉัน</h1>
      </header>

      <div className="flex flex-col gap-5 px-5">
        <Link href="/app/me/profile" className="flex items-center gap-4 rounded-2xl border border-line bg-card p-4">
          <Avatar url={p.avatar_url} name={p.display_name} size={64} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-xl font-semibold">{p.display_name}</span>
            <span className="block truncate text-[13px] text-muted">{p.username ? `@${p.username} · ` : ""}{user.email}</span>
          </span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-muted"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>

        <nav aria-label="สรุป" className="grid grid-cols-3 overflow-hidden rounded-2xl border border-line bg-card text-center">
          <Link href="/app/me/stats" className="flex flex-col py-3"><span className="font-display text-lg font-semibold tabular">{km(s.distance_m, 0)}</span><span className="text-[11px] text-muted">กม. รวม</span></Link>
          <Link href="/app/friends?tab=followers" className="flex flex-col border-x border-line py-3"><span className="font-display text-lg font-semibold">{followers}</span><span className="text-[11px] text-muted">ผู้ติดตาม</span></Link>
          <Link href="/app/friends?tab=following" className="flex flex-col py-3"><span className="font-display text-lg font-semibold">{following}</span><span className="text-[11px] text-muted">กำลังติดตาม</span></Link>
        </nav>

        <MenuGroup title="บัญชี">
          <MenuRow href="/app/me/profile" icon={<UserCircleIcon />} label="แก้ไขโปรไฟล์" />
          <MenuRow href="/app/me/privacy" icon={<LockIcon />} label="ความเป็นส่วนตัว" value={publicOn === 2 ? "สาธารณะ" : publicOn === 0 ? "ส่วนตัว" : "บางส่วน"} />
          <MenuRow href="/app/notifications?tab=settings" icon={<BellIcon />} label="การแจ้งเตือน" />
          <MenuRow href="/app/me/connections" icon={<LinkIcon />} label="เชื่อมต่อ Strava / นาฬิกา" value={strava ? "เชื่อมแล้ว" : "ยังไม่เชื่อม"} />
        </MenuGroup>

        <MenuGroup title="การวิ่งของฉัน">
          <MenuRow href="/app/me/stats" icon={<ChartIcon />} label="สถิติและเหรียญ" value={`${s.events} งาน`} />
          <MenuRow href="/app/me/certificates" icon={<MedalIcon />} label="ใบประกาศ" value={certs ? `${certs} ใบ` : undefined} />
          <MenuRow href="/app/crews" icon={<UsersIcon />} label="แก๊งของฉัน" value={crews.length ? `${crews.length} แก๊ง` : undefined} />
          <MenuRow href="/app/calendar" icon={<CalendarMonthIcon />} label="ปฏิทินนัดวิ่ง" />
          <MenuRow href="/app/my-events" icon={<TicketIcon />} label="งานที่สมัคร" />
          <MenuRow href="/app/runs/import" icon={<WatchIcon />} label="นำเข้าจากนาฬิกา" />
        </MenuGroup>

        <MenuGroup title="อื่น ๆ">
          {p.username
            ? <MenuRow href={`/u/${p.username}`} icon={<GlobeIcon />} label="หน้าเว็บของฉัน" value={`/u/${p.username}`} />
            : <MenuRow href="/app/me/profile" icon={<GlobeIcon />} label="หน้าเว็บของฉัน" value="ตั้งชื่อผู้ใช้ก่อน" />}
          {user.orgs.length > 0
            ? user.orgs.map((o) => <MenuRow key={o.id} href={`/org/${o.id}`} icon={<FlagIcon />} label={`จัดงาน: ${o.name}`} value={o.status === "approved" ? "อนุมัติแล้ว" : o.status === "pending" ? "รออนุมัติ" : "ถูกระงับ"} />)
            : <MenuRow href="/org/new" icon={<FlagIcon />} label="สมัครเป็นผู้จัดงาน" />}
          {user.role === "admin" && <MenuRow href="/admin" icon={<ShieldIcon />} label="หน้า Admin" tone="lime" />}
          <MenuRow href="/api/me/export" icon={<DownloadIcon />} label="ดาวน์โหลดข้อมูลของฉัน" value="JSON" download />
        </MenuGroup>

        <form action="/auth/signout" method="post" className="overflow-hidden rounded-2xl border border-line bg-card">
          <button className="flex min-h-14 w-full items-center gap-3.5 px-4 text-left text-[15px] text-[#ff8a8a]"><LogoutIcon />ออกจากระบบ</button>
        </form>
      </div>
    </main>
  );
}
