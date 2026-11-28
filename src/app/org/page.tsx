import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "ผู้จัดงาน" };

export default async function OrgHome() {
  const user = await requireUser("/org");
  if (user.orgs.length === 1) redirect(`/org/${user.orgs[0].id}`);
  if (user.orgs.length === 0) redirect("/org/new");
  return (
    <main className="theme-staff min-h-dvh px-5 py-10">
      <div className="mx-auto flex max-w-lg flex-col gap-3">
        <h1 className="font-display text-3xl font-semibold text-navy">เลือกผู้จัดงาน</h1>
        {user.orgs.map((o) => <Link key={o.id} href={`/org/${o.id}`} className="rounded-xl border border-line-light bg-white p-4 font-semibold">{o.name}</Link>)}
        <Link href="/org/new" className="text-sm text-royal">+ สมัครผู้จัดงานอีกราย</Link>
      </div>
    </main>
  );
}
