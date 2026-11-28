import { requireUser } from "@/lib/auth";
import { myRegistrations } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { ImportForm } from "./import-form";

export const metadata = { title: "นำเข้าจากนาฬิกา" };

export default async function ImportPage() {
  const user = await requireUser("/app/runs/import");
  const regs = (await myRegistrations(user.id))
    .filter((r) => r.status === "registered" && r.distance && ["published", "registration_closed", "ongoing", "completed"].includes(r.event.status))
    .map((r) => ({
      id: r.id, title: `${r.event.name} · ${r.distance!.label}`,
      from: Date.parse(r.event.start_at) - (r.event.event_type === "onsite" ? 2 * 3600e3 : 0), to: Date.parse(r.event.end_at),
    }));
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-8">
      <PageHead title="นำเข้าจากนาฬิกา" back="/app/runs" />
      <ImportForm regs={regs} />
    </main>
  );
}
