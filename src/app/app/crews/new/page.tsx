import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/page-head";
import { createCrewAction } from "@/app/actions/crews";
import { CrewForm } from "../crew-form";

export const metadata = { title: "สร้างแก๊ง" };

export default async function NewCrew() {
  await requireUser("/app/crews/new");
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-10">
      <PageHead title="สร้างแก๊งวิ่ง" back="/app/crews" />
      <div className="px-5"><CrewForm action={createCrewAction} submitLabel="สร้างแก๊ง" /></div>
    </main>
  );
}
