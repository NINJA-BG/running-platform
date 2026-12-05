import type { NextRequest } from "next/server";
import { withActor } from "@/lib/api";
import { startSession, getSession } from "@/lib/db";

// Start (or resume) a running session. Returns the server's view of it.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { registration?: string | null; group?: string | null; day?: string | null; client?: string; sport?: string; run_type?: string | null };
  return withActor(async (actor) => {
    const id = await startSession(actor, { registrationId: body.registration ?? null, groupId: body.group ?? null, appointmentId: body.day ?? null, client: body.client ?? null, sport: body.sport ?? null, runType: body.run_type ?? null });
    const s = await getSession(id);
    return { id, distance_m: s?.distance_m ?? 0, last_seq: s?.last_seq ?? 0, status: s?.status ?? "active", started_at: s?.started_at ?? null };
  });
}
