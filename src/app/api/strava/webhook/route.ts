import { NextResponse, after, type NextRequest } from "next/server";
import { stravaConfigured } from "@/lib/config";
import { disconnectAthlete, syncOne, verifyToken } from "@/lib/strava";

// Strava push events: a new activity on a connected account is imported right away.
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (!stravaConfigured() || q.get("hub.mode") !== "subscribe" || q.get("hub.verify_token") !== verifyToken()) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json({ "hub.challenge": q.get("hub.challenge") });
}

type Evt = { object_type: string; object_id: number; aspect_type: string; owner_id: number; subscription_id: number; updates?: Record<string, string> };

export async function POST(req: NextRequest) {
  const e = (await req.json().catch(() => null)) as Evt | null;
  // Strava wants a 200 within 2 s; work happens after the response.
  if (e && stravaConfigured()) {
    after(async () => {
      try {
        if (e.object_type === "athlete" && e.updates?.authorized === "false") await disconnectAthlete(e.owner_id);
        else if (e.object_type === "activity" && e.aspect_type === "create") await syncOne(e.owner_id, e.object_id);
      } catch (err) {
        console.error("strava webhook", err);
      }
    });
  }
  return NextResponse.json({ ok: true });
}
