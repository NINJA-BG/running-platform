import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { StaffHead } from "@/components/staff-shell";
import { Alert, Badge } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { updateUser } from "@/app/actions/admin";
import { thDate } from "@/lib/format";

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const me = await getCurrentUser();
  const supabase = await createClient();
  let q = supabase.from("users").select("id,email,role,status,created_at").order("created_at", { ascending: false }).limit(200);
  const term = (sp.q ?? "").trim().replace(/[%_,()]/g, "");
  if (term) q = q.ilike("email", `%${term}%`);
  const { data: users } = await q;
  const ids = (users ?? []).map((u) => u.id);
  const { data: profs } = ids.length ? await supabase.from("user_profiles").select("user_id,display_name,username").in("user_id", ids) : { data: [] };
  const p = new Map((profs ?? []).map((x) => [x.user_id, x]));
  const back = `/admin/users${term ? `?q=${encodeURIComponent(term)}` : ""}`;
  return (
    <>
      <StaffHead title="ผู้ใช้" sub="เปลี่ยนสิทธิ์ Admin หรือระงับบัญชี ทุกการเปลี่ยนแปลงถูกบันทึกใน Audit log" />
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">{sp.ok}</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      <form className="mb-4 flex gap-2"><label htmlFor="uq" className="sr-only">ค้นหาอีเมล</label><input id="uq" name="q" defaultValue={sp.q} placeholder="ค้นหาด้วยอีเมล" className="h-10 w-72 rounded-lg border border-[#cbd3e1] bg-white px-3 text-sm" /><button className="h-10 rounded-lg border border-[#cbd3e1] bg-white px-4 text-sm">ค้นหา</button></form>
      <div className="overflow-x-auto rounded-2xl border border-line-light bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-xs text-slate-muted"><tr><th className="px-5 py-3 font-medium">ผู้ใช้</th><th className="px-3 py-3 font-medium">สมัครเมื่อ</th><th className="px-3 py-3 font-medium">สิทธิ์</th><th className="px-5 py-3 font-medium text-right">จัดการ</th></tr></thead>
          <tbody>
            {(users ?? []).map((u) => (
              <tr key={u.id} className="border-t border-[#eef1f6]">
                <td className="px-5 py-3"><div className="font-medium">{p.get(u.id)?.display_name ?? "-"}</div><div className="text-xs text-slate-muted">{u.email}{p.get(u.id)?.username ? ` · @${p.get(u.id)?.username}` : ""}</div></td>
                <td className="px-3 py-3">{thDate(u.created_at)}</td>
                <td className="px-3 py-3"><Badge tone={u.role === "admin" ? "info" : "neutral"}>{u.role === "admin" ? "Admin" : "Runner"}</Badge>{u.status === "suspended" && <Badge tone="bad">ระงับ</Badge>}</td>
                <td className="px-5 py-3 text-right">
                  {u.id !== me?.id && (
                    <div className="inline-flex gap-2">
                      <form action={updateUser}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="role" value={u.role === "admin" ? "runner" : "admin"} /><input type="hidden" name="back" value={back} />
                        <ConfirmButton message={u.role === "admin" ? "ถอดสิทธิ์ Admin?" : "ให้สิทธิ์ Admin กับผู้ใช้นี้? เขาจะจัดการระบบได้ทั้งหมด"} className="h-8 rounded-lg border border-[#cbd3e1] px-3 text-xs">{u.role === "admin" ? "ถอด Admin" : "ตั้งเป็น Admin"}</ConfirmButton></form>
                      <form action={updateUser}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="status" value={u.status === "active" ? "suspended" : "active"} /><input type="hidden" name="back" value={back} />
                        <ConfirmButton message={u.status === "active" ? "ระงับบัญชีนี้? เขาจะเข้าใช้งานไม่ได้" : "เปิดใช้งานบัญชีนี้อีกครั้ง?"} className={`h-8 rounded-lg border px-3 text-xs ${u.status === "active" ? "border-[#fca5a5] text-[#b91c1c]" : "border-[#86efac] text-ok"}`}>{u.status === "active" ? "ระงับ" : "เปิดใช้งาน"}</ConfirmButton></form>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
