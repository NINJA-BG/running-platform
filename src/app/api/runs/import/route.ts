import type { NextRequest } from "next/server";
import { withActor } from "@/lib/api";
import { importRun } from "@/lib/db";

// Body: { points: [{t, lat, lng, alt, hr}], sport, registration, source }
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { points?: unknown; sport?: string; registration?: string | null; source?: string };
  return withActor((actor) => importRun(actor, { points: body.points, sport: body.sport ?? null, registrationId: body.registration ?? null, source: body.source ?? null }));
}
