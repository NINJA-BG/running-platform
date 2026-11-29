import { StarIcon, UsersIcon } from "@/components/icons";
// Pictograms for each sport, plus a round colored badge for lists.
const RUNNER = (
  <>
    <circle cx="14.6" cy="4.3" r="2.2" fill="currentColor" stroke="none" />
    <path d="M12.8 8.2 10.9 13.4M12.8 8.2l-3.2 1.4-2 2.6M12.8 8.2l2.6 2.4 2.8-.3M10.9 13.4l3.2 2.3-.9 4.6M10.9 13.4l-2.4 2.7-3.6.5" />
  </>
);
const WALKER = (
  <>
    <circle cx="12.6" cy="4.3" r="2.2" fill="currentColor" stroke="none" />
    <path d="M12.2 8.3l-.6 5.4M12.2 8.3 9.8 11.4M12.2 8.3l2.4 3M11.6 13.7l-1.9 6.4M11.6 13.7l2.6 3.2.4 3.2" />
  </>
);

export function SportGlyph({ sport, size = 20, className }: { sport: string; size?: number; className?: string }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.1, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, className };
  if (sport === "walk") return <svg {...p}>{WALKER}</svg>;
  if (sport === "hike") return <svg {...p}>{WALKER}<path d="M16.4 10.6 18 21" /></svg>;
  if (sport === "trail_run") return <svg {...p}>{RUNNER}<path d="M2.5 22.5 8 19.5l3 1.6 4.5-3 6 4.4" strokeWidth={1.6} /></svg>;
  return <svg {...p}>{RUNNER}</svg>;
}

const TONE: Record<string, string> = {
  run: "bg-[linear-gradient(140deg,#d9ff5c,#9fd61a)] text-ink",
  trail_run: "bg-[linear-gradient(140deg,#ffcf6b,#f08a24)] text-ink",
  walk: "bg-[linear-gradient(140deg,#8ff0d8,#2fbf9f)] text-ink",
  hike: "bg-[linear-gradient(140deg,#a9d6ff,#4c8ee8)] text-ink",
};

export function SportBadge({ sport, size = 44, ring }: { sport: string; size?: number; ring?: "event" | "group" | null }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span className={`flex size-full items-center justify-center rounded-full shadow-[0_6px_16px_-6px_rgba(198,244,50,.45)] ${TONE[sport] ?? TONE.run}`}>
        <SportGlyph sport={sport} size={Math.round(size * 0.64)} />
      </span>
      {ring && (
        <span className={`absolute -bottom-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full border-2 border-card text-[9px] font-bold ${ring === "event" ? "bg-[#ffb020] text-ink" : "bg-[#5b8cff] text-white"}`} aria-hidden="true">
          {ring === "event" ? <StarIcon size={10} /> : <UsersIcon size={10} />}
        </span>
      )}
    </span>
  );
}
