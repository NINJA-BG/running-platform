"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/app", label: "หน้าหลัก", icon: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /> },
  { href: "/app/crews", label: "แก๊ง", icon: <><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 5.6a3 3 0 0 1 0 5.8M17 13.6a5.5 5.5 0 0 1 3.5 5.4" /></> },
  { href: "/app/run", label: "วิ่ง", icon: <><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l5.5-3.5z" /></> },
  { href: "/app/runs", label: "ประวัติ", icon: <path d="M8 21V11M12 21V5M16 21v-7" /> },
  { href: "/app/me", label: "ฉัน", icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></> },
];

export function RunnerNav() {
  const path = usePathname();
  if (path.startsWith("/app/run") && !path.startsWith("/app/runs")) return null;
  return (
    <nav aria-label="เมนูหลัก" className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-[#111413] px-1 pb-[max(env(safe-area-inset-bottom),12px)] pt-2 md:hidden">
      {items.map((i) => {
        const on = i.href === "/app" ? path === "/app" : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`flex flex-col items-center gap-1 text-[11px] ${on ? "font-semibold text-lime" : "text-muted"}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{i.icon}</svg>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function RunnerSideNav({ orgs, isAdmin }: { orgs: { id: string; name: string }[]; isAdmin: boolean }) {
  const path = usePathname();
  const all = [
    ...items,
    { href: "/app/calendar", label: "ปฏิทิน", icon: null },
    { href: "/app/friends", label: "เพื่อน", icon: null },
    { href: "/app/notifications", label: "แจ้งเตือน", icon: null },
    { href: "/races", label: "งานวิ่งทั่วไทย", icon: null },
    { href: "/events", label: "กิจกรรมใน Wing", icon: null },
    { href: "/app/my-events", label: "งานที่สมัคร", icon: null },
    { href: "/app/groups", label: "วิ่งกลุ่มครั้งเดียว", icon: null },
  ];
  return (
    <aside className="no-print hidden w-56 shrink-0 flex-col gap-6 border-r border-line px-3 py-6 md:flex">
      <Link href="/app" className="px-3 font-display text-lg font-extrabold italic text-lime">Wing</Link>
      <nav aria-label="เมนูนักวิ่ง" className="flex flex-col gap-1">
        {all.map((i) => {
          const on = i.href === "/app" ? path === "/app" : path.startsWith(i.href);
          return <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`rounded-lg px-3 py-2 text-sm ${on ? "bg-lime-soft font-semibold text-lime" : "text-soft hover:text-paper"}`}>{i.label}</Link>;
        })}
      </nav>
      {(orgs.length > 0 || isAdmin) && (
        <div className="flex flex-col gap-1 border-t border-line pt-4">
          <span className="px-3 text-xs text-muted">สลับพื้นที่ทำงาน</span>
          {orgs.map((o) => <Link key={o.id} href={`/org/${o.id}`} className="rounded-lg px-3 py-2 text-sm text-soft hover:text-paper">{o.name}</Link>)}
          {isAdmin && <Link href="/admin" className="rounded-lg px-3 py-2 text-sm text-soft hover:text-paper">Admin</Link>}
        </div>
      )}
    </aside>
  );
}
