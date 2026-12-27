import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getEvent, myResults } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { duration, km } from "@/lib/format";

export const metadata = { title: "ใบประกาศ" };

export default async function Certificates() {
  const user = await requireUser("/app/me/certificates");
  const results = await myResults(user.id);
  const done = results.filter((r) => r.completed).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const evs = await Promise.all(done.map((r) => getEvent(r.event_id)));
  const certs = done.flatMap((r, i) => (evs[i] ? [{ id: r.id, distance_m: r.distance_m, elapsed_seconds: r.elapsed_seconds, status: r.status, events: { name: evs[i]!.name, start_at: evs[i]!.start_at } }] : []));
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-8">
      <PageHead title="ใบประกาศ" back="/app/me" />
      <div className="flex flex-col gap-4 px-5">
        <section className="flex flex-col gap-2">
                    {certs.length === 0 ? <p className="text-sm text-muted">จบงานที่ผลผ่านการตรวจแล้ว ใบประกาศจะอยู่ที่นี่</p> : certs.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-card px-3.5 py-3">
              <div className="min-w-0"><p className="truncate text-sm font-medium">{c.events.name}</p><p className="text-xs text-muted">{km(c.distance_m)} กม. · {duration(c.elapsed_seconds)} · {c.status === "verified" ? "ผ่านการตรวจ" : c.status === "pending" ? "รอตรวจ" : "ไม่ผ่านการตรวจ"}</p></div>
              {c.status === "verified" ? <Link href={`/app/certificate/${c.id}`} className="shrink-0 rounded-full border border-lime px-3.5 py-2 text-[13px] font-semibold text-lime">เปิด / พิมพ์</Link> : null}
            </div>
          ))}
        </section>

      </div>
    </main>
  );
}
