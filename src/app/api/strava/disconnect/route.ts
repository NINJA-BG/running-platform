import { withActor } from "@/lib/api";
import { disconnect } from "@/lib/strava";

export async function POST() {
  return withActor(async (actor) => { await disconnect(actor.id); return { ok: true }; });
}
