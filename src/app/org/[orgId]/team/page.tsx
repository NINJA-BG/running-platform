import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { StaffHead } from "@/components/staff-shell";
import { Alert } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { addMember, removeMember } from "@/app/actions/org";

export default async function Team({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { orgId } = await params;
  const sp = await searchParams;
  const me = await getCurrentUser();
  const supabase = await createClient();
  const { data: members } = await supabase.from("organizer_members").select("user_id,member_role,created_at").eq("organizer_id", orgId);
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profs } = ids.length ? await supabase.from("user_profiles").select("user_id,display_name").in("user_id", ids) : { data: [] };
  const name = new Map((profs ?? []).map((p) => [p.user_id, p.display_name]));
  const isOwner = (members ?? []).some((m) => m.user_id === me?.id && m.member_role === "owner") || me?.role === "admin";
  return (
    <>
      <StaffHead title="ทีมงาน" sub="ทีมงานเห็นและจัดการได้เฉพาะกิจกรรมของผู้จัดงานนี้" />
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">เพิ่มทีมงานแล้ว</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      <div className="mb-5 overflow-hidden rounded-2xl border border-line-light bg-white">
        {(members ?? []).map((m) => (
          <div key={m.user_id} className="flex items-center justify-between border-t border-[#eef1f6] px-5 py-3 first:border-t-0">
            <span className="font-medium">{name.get(m.user_id) ?? "สมาชิก"} <span className="text-xs text-slate-muted">{m.member_role === "owner" ? "เจ้าของ" : "ทีมงาน"}</span></span>
            {isOwner && m.user_id !== me?.id && (
              <form action={removeMember}><input type="hidden" name="org" value={orgId} /><input type="hidden" name="user_id" value={m.user_id} /><ConfirmButton message="นำคนนี้ออกจากทีม?" className="text-sm text-bad">นำออก</ConfirmButton></form>
            )}
          </div>
        ))}
      </div>
      {isOwner && (
        <form action={addMember} className="flex flex-wrap items-end gap-3 rounded-2xl border border-line-light bg-white p-4">
          <input type="hidden" name="org" value={orgId} />
          <label className="flex flex-col gap-1 text-sm">อีเมลของทีมงาน (ต้องสมัครสมาชิกแล้ว)<input name="email" type="email" required className="h-10 w-72 rounded-lg border border-[#cbd3e1] px-3" /></label>
          <button className="h-10 rounded-lg bg-royal px-4 text-sm font-semibold text-white">+ เพิ่มทีมงาน</button>
        </form>
      )}
    </>
  );
}
