import { nowMs } from "@/lib/time";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHead } from "@/components/page-head";
import { isoToBangkokLocal, km, thDate } from "@/lib/format";
import { CreateGroupForm } from "./create-form";
import { JoinByCode } from "./join-form";

export const metadata = { title: "วิ่งกลุ่ม" };

export default async function Groups({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "list" } = await searchParams;
  const user = await requireUser("/app/groups");
  const supabase = await createClient();
  const { data } = await supabase.from("group_run_members").select("group_runs(id,name,start_at,target_m,code)").eq("user_id", user.id);
  type G = { group_runs: { id: string; name: string; start_at: string; target_m: number | null; code: string } };
  const groups = ((data ?? []) as unknown as G[]).map((x) => x.group_runs).sort((a, b) => Date.parse(b.start_at) - Date.parse(a.start_at));
  const tomorrow6 = isoToBangkokLocal(new Date(Math.ceil((nowMs() + 7 * 3600e3) / 86400e3) * 86400e3 - 7 * 3600e3 + 6 * 3600e3).toISOString());
  const tabs = [["list", "กลุ่มของฉัน"], ["create", "สร้างกลุ่ม"], ["join", "เข้าร่วมด้วยรหัส"]] as const;
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-6">
      <PageHead title="วิ่งกลุ่ม" back="/app" />
      <nav className="mx-5 grid grid-cols-3 gap-1 rounded-xl bg-card p-1" aria-label="เมนูวิ่งกลุ่ม">
        {tabs.map(([k, l]) => <Link key={k} href={`/app/groups?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`flex h-10 items-center justify-center rounded-lg text-[13px] ${tab === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{l}</Link>)}
      </nav>
      <div className="px-5">
        {tab === "create" ? <CreateGroupForm defaultStart={tomorrow6} /> : tab === "join" ? (
          <div className="flex flex-col gap-3"><p className="text-sm text-muted">ใส่รหัส 4 ตัวที่เพื่อนส่งมา หรือเปิดลิงก์เชิญจากแชทได้เลย</p><JoinByCode /></div>
        ) : groups.length === 0 ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-line-2 p-6 text-center">
            <p className="font-semibold">ยังไม่มีกลุ่ม</p>
            <Link href="/app/groups?tab=create" className="rounded-full bg-lime px-4 py-3 font-semibold text-ink">สร้างวิ่งกลุ่ม</Link>
            <Link href="/app/groups?tab=join" className="text-sm text-soft underline">มีรหัสกลุ่มแล้ว · เข้าร่วม</Link>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {groups.map((g) => (
              <Link key={g.id} href={`/app/groups/${g.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3">
                <div><p className="font-semibold">{g.name}</p><p className="text-xs text-muted">{thDate(g.start_at, true)}{g.target_m ? ` · ${km(g.target_m, 1)} กม.` : ""} · รหัส {g.code}</p></div>
                <span className="text-sm text-lime">{Date.parse(g.start_at) < nowMs() - 6 * 3600e3 ? "ดูสรุป" : "ห้องรอ"}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
