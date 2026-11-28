import { requireOrgMember } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { listCategories } from "@/lib/db";
import { StaffHead } from "@/components/staff-shell";
import { NewEventForm } from "./new-event-form";
import { createEvent } from "@/app/actions/org";
import { isoToBangkokLocal } from "@/lib/format";

export default async function NewEvent({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  await requireOrgMember(orgId);
  const cats = await listCategories();
  const d = (days: number, h: number) => isoToBangkokLocal(new Date(Math.floor((nowMs() + 7 * 3600e3) / 86400e3) * 86400e3 - 7 * 3600e3 + days * 86400e3 + h * 3600e3).toISOString());
  return (
    <>
      <StaffHead title="สร้างกิจกรรม" sub="กรอกรายละเอียดและใส่แบนเนอร์ ไม่ต้องวาดเส้นทาง" />
      <NewEventForm action={createEvent} orgId={orgId} categories={cats} d={{ reg_start_at: d(0, 0), reg_end_at: d(13, 23), start_at: d(14, 5), end_at: d(21, 23) }} />
    </>
  );
}
