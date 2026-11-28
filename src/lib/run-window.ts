// When a registered runner can record a run for an event (same rule the server enforces in startSession).
export type RunWindow = { state: "open" | "before" | "over" | "closed"; opensAt: string };

export function runWindow(e: { start_at: string; end_at: string; event_type: string; status: string }, now = Date.now()): RunWindow {
  const early = e.event_type === "onsite" ? 2 * 3600e3 : 0;
  const opens = Date.parse(e.start_at) - early;
  const opensAt = new Date(opens).toISOString();
  if (!["published", "registration_closed", "ongoing"].includes(e.status)) return { state: e.status === "completed" || e.status === "archived" ? "over" : "closed", opensAt };
  if (now > Date.parse(e.end_at)) return { state: "over", opensAt };
  if (now < opens) return { state: "before", opensAt };
  return { state: "open", opensAt };
}
