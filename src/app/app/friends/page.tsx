import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHead } from "@/components/page-head";
import { Alert, Avatar, Empty } from "@/components/ui";
import { toggleFollow } from "@/app/actions/social";
import { ShareProfile } from "./share-profile";

export const metadata = { title: "เพื่อน" };

type Person = { user_id: string; display_name: string; username: string | null; avatar_url: string | null; meta?: string };

export default async function Friends({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; error?: string }> }) {
  const { tab = "find", q = "", error } = await searchParams;
  const user = await requireUser("/app/friends");
  const supabase = await createClient();
  const [{ data: following }, { data: followers }] = await Promise.all([
    supabase.from("follows").select("followee_id").eq("follower_id", user.id),
    supabase.from("follows").select("follower_id").eq("followee_id", user.id),
  ]);
  const iFollow = new Set((following ?? []).map((f) => f.followee_id));
  const followsMe = new Set((followers ?? []).map((f) => f.follower_id));

  let people: Person[] = [];
  const term = q.trim().replace(/[%_,()]/g, "");
  if (term) {
    const { data } = await supabase.from("user_profiles").select("user_id,display_name,username,avatar_url").or(`display_name.ilike.%${term}%,username.ilike.%${term.replace(/^@/, "")}%`).neq("user_id", user.id).limit(30);
    people = data ?? [];
  } else if (tab === "following" || tab === "followers") {
    const ids = [...(tab === "following" ? iFollow : followsMe)];
    if (ids.length) {
      const { data } = await supabase.from("user_profiles").select("user_id,display_name,username,avatar_url").in("user_id", ids);
      people = data ?? [];
    }
  } else {
    const { data } = await supabase.rpc("suggest_people", { p_limit: 20 });
    people = ((data ?? []) as (Person & { reason: string })[]).map((p) => ({ ...p, meta: p.reason }));
  }

  const tabs = [["find", "แนะนำ"], ["following", `ติดตาม ${iFollow.size}`], ["followers", `ผู้ติดตาม ${followsMe.size}`]] as const;
  const back = `/app/friends?tab=${tab}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 pb-6">
      <PageHead title="เพื่อน" back="/app/me" right={<ShareProfile username={user.profile.username} />} />
      <div className="flex flex-col gap-3 px-5">
        {error && <Alert tone="bad">{error}</Alert>}
        {!user.profile.username && <Alert tone="info">ตั้งชื่อผู้ใช้ใน <Link href="/app/me" className="text-lime underline">หน้าฉัน</Link> ก่อน เพื่อนถึงจะค้นเจอและเปิดหน้าเว็บของคุณได้</Alert>}
        <form role="search" className="flex gap-2">
          <input type="hidden" name="tab" value={tab} />
          <label htmlFor="fq" className="sr-only">ค้นหานักวิ่ง</label>
          <input id="fq" name="q" defaultValue={q} placeholder="ค้นหาชื่อ หรือ @ชื่อผู้ใช้" className="min-h-12 flex-1 rounded-xl border border-line bg-card px-3.5 text-paper placeholder:text-[#7a827e]" />
          <button className="rounded-xl bg-card px-4 text-sm text-soft">ค้นหา</button>
        </form>
        {!q && (
          <nav aria-label="รายชื่อ" className="grid grid-cols-3 gap-1 rounded-xl bg-card p-1">
            {tabs.map(([k, l]) => <Link key={k} href={`/app/friends?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`flex h-10 items-center justify-center rounded-lg text-[13px] ${tab === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{l}</Link>)}
          </nav>
        )}
        {people.length === 0 ? (
          <Empty title={q ? `ไม่พบ "${q}"` : tab === "find" ? "ยังไม่มีคนแนะนำ" : "ยังไม่มีรายชื่อ"}>{q ? "ลองค้นด้วยชื่ออื่น หรือส่งลิงก์โปรไฟล์ให้เพื่อน" : tab === "find" ? "เข้าร่วมงานหรือวิ่งกลุ่ม แล้วจะเห็นคนที่วิ่งด้วยกันที่นี่" : null}</Empty>
        ) : people.map((p) => {
          const on = iFollow.has(p.user_id);
          const mutual = on && followsMe.has(p.user_id);
          return (
            <div key={p.user_id} className="flex items-center gap-3 rounded-2xl bg-ink-2 px-3 py-2.5">
              <Avatar url={p.avatar_url} name={p.display_name} size={44} />
              <Link href={p.username ? `/u/${p.username}` : "#"} className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{p.display_name}</span>
                <span className="block truncate text-xs text-muted">{p.username ? `@${p.username}` : ""}{p.meta ? ` · ${p.meta}` : followsMe.has(p.user_id) && !on ? " · ติดตามคุณ" : ""}</span>
              </Link>
              {mutual && <Link href="/app/calendar?new=1" aria-label={`ชวน ${p.display_name} วิ่ง`} className="flex size-10 items-center justify-center rounded-full border border-line-2 text-lime">➚</Link>}
              <form action={toggleFollow}>
                <input type="hidden" name="user_id" value={p.user_id} />
                <input type="hidden" name="follow" value={on ? "0" : "1"} />
                <input type="hidden" name="back" value={back} />
                <button aria-pressed={on} className={`h-10 min-w-24 rounded-full px-3 text-[13px] font-semibold ${on ? "border border-line-2" : "bg-lime text-ink"}`}>{on ? (mutual ? "เพื่อนกัน" : "ติดตามอยู่") : followsMe.has(p.user_id) ? "ติดตามกลับ" : "ติดตาม"}</button>
              </form>
            </div>
          );
        })}
      </div>
    </main>
  );
}
