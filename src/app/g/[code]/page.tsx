import { requireConfigured } from "@/lib/config-guard";
import { redirect } from "next/navigation";
import { PublicHeader } from "@/components/public-header";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { km, thDate } from "@/lib/format";
import { JoinByCode } from "@/app/app/groups/join-form";

export default async function GroupInvite({ params }: { params: Promise<{ code: string }> }) {
  requireConfigured();
  const { code } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/g/${code}`);
  const supabase = await createClient();
  const { data } = await supabase.rpc("find_group_by_code", { p_code: code });
  const g = data as { id: string; name: string; start_at: string; target_m: number | null; meeting_point: string | null; owner_name: string; members: number } | null;
  return (
    <div className="theme-runner min-h-dvh">
      <PublicHeader />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-5 py-10">
        <h1 className="font-display text-2xl font-semibold">คำเชิญวิ่งกลุ่ม</h1>
        {g ? (
          <div className="rounded-2xl border border-lime bg-card p-4">
            <p className="text-lg font-semibold">{g.name}</p>
            <p className="text-sm text-muted">โดย {g.owner_name} · {thDate(g.start_at, true)}{g.target_m ? ` · ${km(g.target_m, 1)} กม.` : ""} · เข้าร่วมแล้ว {g.members} คน</p>
            {g.meeting_point && <p className="text-sm text-soft">จุดนัด: {g.meeting_point}</p>}
          </div>
        ) : (
          <p className="text-bad-dark">ไม่พบกลุ่มรหัสนี้ ลองเช็กกับเพื่อนอีกครั้ง</p>
        )}
        {g && <JoinByCode defaultCode={code.toUpperCase()} hideInput />}
      </main>
    </div>
  );
}
