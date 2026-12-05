import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { discoverCrews, myCrews } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { CrewAvatar } from "@/components/crew-avatar";
import { UsersIcon } from "@/components/icons";

export const metadata = { title: "แก๊งวิ่ง" };

export default async function CrewsPage() {
  const user = await requireUser("/app/crews");
  const [mine, all] = await Promise.all([myCrews(user.id), discoverCrews(30)]);
  const mineIds = new Set(mine.map((c) => c.id));
  const others = all.filter((c) => !mineIds.has(c.id));
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-5 pb-10">
      <PageHead title="แก๊งวิ่ง" right={<Link href="/app/crews/new" className="flex min-h-10 items-center rounded-full bg-lime px-4 text-sm font-semibold text-ink">+ สร้างแก๊ง</Link>} />
      <section aria-labelledby="mine-h" className="flex flex-col gap-2 px-5">
        <h2 id="mine-h" className="text-[15px] font-semibold">แก๊งของฉัน</h2>
        {mine.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-2 px-5 py-8 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-lime-soft text-lime"><UsersIcon size={28} /></span>
            <p className="font-semibold">ยังไม่มีแก๊ง</p>
            <p className="text-sm text-muted">สร้างแก๊งแล้วลงตารางวิ่งให้เพื่อนกดจอย หรือเข้าแก๊งที่มีอยู่ด้านล่าง</p>
          </div>
        ) : mine.map((c) => (
          <Link key={c.id} href={`/app/crews/${c.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3">
            <CrewAvatar name={c.name} url={c.photo_url} size={52} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{c.name}</span>
              <span className="text-xs text-muted">{c.members} คน · {c.my.status === "pending" ? "รออนุมัติ" : c.my.role === "owner" ? "หัวแก๊ง" : c.my.role === "admin" ? "แอดมินแก๊ง" : "สมาชิก"}</span>
            </span>
            <span className="text-muted" aria-hidden="true">›</span>
          </Link>
        ))}
      </section>
      {others.length > 0 && (
        <section aria-labelledby="find-h" className="flex flex-col gap-2 px-5">
          <h2 id="find-h" className="text-[15px] font-semibold">แก๊งอื่น ๆ</h2>
          {others.map((c) => (
            <Link key={c.id} href={`/c/${c.code}`} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3">
              <CrewAvatar name={c.name} url={c.photo_url} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{c.name}</span>
                <span className="text-xs text-muted">{c.members} คน · {c.join_mode === "open" ? "จอยได้ทันที" : "ต้องขออนุมัติ"}</span>
              </span>
              <span className="rounded-full border border-lime px-3 py-1 text-xs font-semibold text-lime">ดู</span>
            </Link>
          ))}
        </section>
      )}
    </main>
  );
}
