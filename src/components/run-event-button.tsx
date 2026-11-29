import Link from "next/link";
import { TimerIcon } from "@/components/icons";
import { runWindow } from "@/lib/run-window";

const when = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

// "Start running for this event" — a real button while the event is open; otherwise says when it opens.
export function RunEventButton({ registrationId, event, done, full }: {
  registrationId: string; event: { start_at: string; end_at: string; event_type: string; status: string }; done?: boolean; full?: boolean;
}) {
  const w = runWindow(event);
  const size = full ? "flex min-h-12 w-full" : "inline-flex min-h-10 px-4";
  if (w.state === "open") {
    return (
      <Link href={`/app/run?registration=${registrationId}`} className={`${size} items-center justify-center gap-2 rounded-full bg-lime text-sm font-semibold text-ink`}>
        <span aria-hidden="true">▶</span>{done ? "วิ่งเพิ่มให้งานนี้" : "เริ่มวิ่งงานนี้"}
      </Link>
    );
  }
  if (w.state === "before") {
    return (
      <span className={`${size} items-center justify-center gap-2 rounded-full border border-line-2 text-sm text-soft`}>
        <TimerIcon size={16} />เริ่มวิ่งได้ {when(w.opensAt)}
      </span>
    );
  }
  return null;
}
