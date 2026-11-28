import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requireOrgMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { StaffShell } from "@/components/staff-shell";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(orgId)) notFound();
  const { user, org } = await requireOrgMember(orgId);
  const supabase = await createClient();
  const { data: o } = await supabase.from("organizers").select("name,status").eq("id", orgId).maybeSingle();
  if (!o) notFound();
  const { data: stats } = await supabase.rpc("organizer_stats", { p_org: orgId });
  const path = (await headers()).get("x-pathname") ?? "";
  const base = `/org/${orgId}`;
  const nav = [
    { href: base, label: "ภาพรวม", current: path === base },
    { href: `${base}/events`, label: "กิจกรรม", current: path.startsWith(`${base}/events`) },
    { href: `${base}/team`, label: "ทีมงาน", current: path.startsWith(`${base}/team`) },
  ];
  const flagged = (stats as { flagged?: number } | null)?.flagged ?? 0;
  if (flagged) nav[0] = { ...nav[0], badge: flagged } as typeof nav[0];
  return (
    <StaffShell title={o.name} subtitle={`Organizer · ${org?.member_role === "owner" ? "เจ้าของ" : user.role === "admin" ? "Admin" : "ทีมงาน"}`} initial={o.name.charAt(0)} nav={nav}
      footer={user.role === "admin" ? <a href="/admin" className="rounded-lg px-3 py-2 text-[#c9d4ee] hover:text-white">Admin</a> : null}>
      {o.status !== "approved" && (
        <div role="status" className="mb-5 rounded-xl border border-[#fcd34d] bg-[#fffbeb] px-4 py-3 text-sm text-[#78350f]">
          {o.status === "pending" ? "บัญชีผู้จัดงานรอ Admin อนุมัติ เมื่ออนุมัติแล้วจะสร้างกิจกรรมได้ และระบบจะแจ้งเตือนคุณ" : "บัญชีผู้จัดงานถูกระงับ ติดต่อผู้ดูแลระบบ"}
        </div>
      )}
      {children}
    </StaffShell>
  );
}
