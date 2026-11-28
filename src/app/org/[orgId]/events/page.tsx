import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { StaffHead } from "@/components/staff-shell";
import { Badge, Empty, LinkButton } from "@/components/ui";
import { EVENT_STATUS_TH, EVENT_STATUS_TONE, EVENT_TYPE_TH, COMP_TYPE_TH } from "@/components/status";
import { thDate } from "@/lib/format";

export default async function OrgEvents({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("events").select("id,name,code,status,event_type,competition_type,start_at,end_at,reject_reason").eq("organizer_id", orgId).order("start_at", { ascending: false });
  const counts = await Promise.all((data ?? []).map((e) => supabase.rpc("event_registered_count", { p_event: e.id }).then((r) => Number(r.data ?? 0))));
  return (
    <>
      <StaffHead title="กิจกรรม" actions={<LinkButton tone="blue" href={`/org/${orgId}/events/new`}>+ สร้างกิจกรรม</LinkButton>} />
      {(data ?? []).length === 0 ? <Empty dark={false} title="ยังไม่มีกิจกรรม">กด “สร้างกิจกรรม” เพื่อเริ่ม</Empty> : (
        <div className="overflow-x-auto rounded-2xl border border-line-light bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-slate-muted"><tr><th className="px-5 py-3 font-medium">กิจกรรม</th><th className="px-3 py-3 font-medium">รูปแบบ</th><th className="px-3 py-3 font-medium">ช่วงงาน</th><th className="px-3 py-3 font-medium">ผู้สมัคร</th><th className="px-5 py-3 font-medium">สถานะ</th></tr></thead>
            <tbody>
              {(data ?? []).map((e, i) => (
                <tr key={e.id} className="border-t border-[#eef1f6]">
                  <td className="px-5 py-3"><Link href={`/org/${orgId}/events/${e.id}`} className="font-medium text-royal">{e.name}</Link><div className="text-xs text-slate-muted">{e.code}</div></td>
                  <td className="px-3 py-3">{EVENT_TYPE_TH[e.event_type]} · {COMP_TYPE_TH[e.competition_type]}</td>
                  <td className="px-3 py-3">{thDate(e.start_at)} – {thDate(e.end_at)}</td>
                  <td className="px-3 py-3">{counts[i]}</td>
                  <td className="px-5 py-3"><Badge tone={EVENT_STATUS_TONE[e.status]}>{EVENT_STATUS_TH[e.status]}</Badge>{e.status === "draft" && e.reject_reason && <div className="mt-1 text-xs text-bad">ถูกส่งกลับ: {e.reject_reason}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
