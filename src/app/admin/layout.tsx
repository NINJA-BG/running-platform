import { headers } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { adminStats } from "@/lib/db";
import { StaffShell } from "@/components/staff-shell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const s = await adminStats();
  const path = (await headers()).get("x-pathname") ?? "";
  const nav = [
    { href: "/admin", label: "ภาพรวมระบบ", current: path === "/admin" },
    { href: "/admin/events", label: "อนุมัติกิจกรรม", badge: s.events_pending, current: path.startsWith("/admin/events") },
    { href: "/admin/organizers", label: "Organizer", badge: s.organizers_pending, current: path.startsWith("/admin/organizers") },
    { href: "/admin/users", label: "ผู้ใช้", current: path.startsWith("/admin/users") },
    { href: "/admin/results", label: "ผลการแข่งขัน", badge: s.results_pending, current: path.startsWith("/admin/results") },
    { href: "/admin/categories", label: "หมวดหมู่", current: path.startsWith("/admin/categories") },
    { href: "/admin/notifications", label: "การแจ้งเตือน", current: path.startsWith("/admin/notifications") },
    { href: "/admin/integrations", label: "การเชื่อมต่อ", current: path.startsWith("/admin/integrations") },
    { href: "/admin/audit", label: "Audit log", current: path.startsWith("/admin/audit") },
  ];
  return (
    <StaffShell title="Platform Admin" subtitle={user.profile.display_name} initial="A" nav={nav}
      footer={<><a href="/setup" className="rounded-lg px-3 py-2 text-[#c9d4ee] hover:text-white">สถานะการตั้งค่า</a>{user.orgs.map((o) => <a key={o.id} href={`/org/${o.id}`} className="rounded-lg px-3 py-2 text-[#c9d4ee] hover:text-white">{o.name}</a>)}</>}>
      {children}
    </StaffShell>
  );
}
