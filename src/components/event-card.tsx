import Link from "next/link";
import { thDate } from "@/lib/format";
import { COMP_TYPE_TH, EVENT_STATUS_TH, EVENT_TYPE_TH } from "@/components/status";

export type EventCardData = {
  id: string;
  name: string;
  event_type: string;
  competition_type: string;
  status: string;
  start_at: string;
  end_at: string;
  reg_end_at: string;
  banner_url: string | null;
  location_name: string | null;
  event_distances?: { label: string }[];
};

export function EventCard({ e, registered }: { e: EventCardData; registered?: boolean }) {
  const virtual = e.event_type === "virtual";
  return (
    <Link href={`/events/${e.id}`} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-card transition hover:border-lime">
      <div
        className={`flex h-24 items-end justify-between bg-cover bg-center px-3.5 py-2.5 ${virtual ? "bg-lime text-ink" : "bg-[#1e2a10] text-lime"}`}
        style={e.banner_url ? { backgroundImage: `linear-gradient(to top, rgba(11,13,12,.85), rgba(11,13,12,.1)), url(${e.banner_url})`, color: "#f4f6f2" } : undefined}
      >
        <span className="font-display text-xl font-extrabold italic">{EVENT_TYPE_TH[e.event_type]}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${registered ? "bg-ink text-lime" : "bg-paper text-ink"}`}>
          {registered ? "สมัครแล้ว" : EVENT_STATUS_TH[e.status]}
        </span>
      </div>
      <div className="flex flex-col gap-1 px-3.5 pb-3.5 pt-3">
        <span className="font-semibold">{e.name}</span>
        <span className="text-[13px] text-muted">{thDate(e.start_at)} – {thDate(e.end_at)}{e.location_name ? ` · ${e.location_name}` : ""}</span>
        <span className="text-xs text-muted">
          {COMP_TYPE_TH[e.competition_type]} · {(e.event_distances ?? []).map((d) => d.label).join(" / ") || "ยังไม่กำหนดระยะ"} · ปิดรับ {thDate(e.reg_end_at)}
        </span>
      </div>
    </Link>
  );
}
