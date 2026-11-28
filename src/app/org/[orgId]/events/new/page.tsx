import { nowMs } from "@/lib/time";
import { createClient } from "@/lib/supabase/server";
import { StaffHead } from "@/components/staff-shell";
import { EventForm } from "@/components/event-form";
import { createEvent } from "@/app/actions/org";
import { isoToBangkokLocal } from "@/lib/format";

export default async function NewEvent({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const supabase = await createClient();
  const { data: cats } = await supabase.from("event_categories").select("id,name").order("sort");
  const d = (days: number, h: number) => isoToBangkokLocal(new Date(Math.floor((nowMs() + 7 * 3600e3) / 86400e3) * 86400e3 - 7 * 3600e3 + days * 86400e3 + h * 3600e3).toISOString());
  return (
    <>
      <StaffHead title="สร้างกิจกรรม" sub="บันทึกเป็นร่างก่อน เพิ่มระยะ เส้นทาง แล้วส่งให้ Admin อนุมัติ" />
      <EventForm action={createEvent} orgId={orgId} categories={cats ?? []} isNew v={{ reg_start_at: d(0, 9), reg_end_at: d(13, 23), start_at: d(14, 5), end_at: d(21, 23) }} />
    </>
  );
}
