import { NextResponse, after, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { apiActor } from "@/lib/auth";
import { connect, syncUser } from "@/lib/strava";

// Strava redirects back here with ?code=…&scope=…&state=…
export async function GET(req: NextRequest) {
  const u = req.nextUrl;
  const back = (q: string) => {
    const r = NextResponse.redirect(new URL(`/app/me/connections?strava=${q}`, req.url));
    r.cookies.delete({ name: "strava_state", path: "/api/strava" });
    return r;
  };
  const actor = await apiActor();
  if (!actor) return NextResponse.redirect(new URL("/login?next=/app/me", req.url));
  if (u.searchParams.get("error")) return back("denied");
  const state = u.searchParams.get("state") ?? "", saved = req.cookies.get("strava_state")?.value ?? "";
  if (!state || state.length !== saved.length || !timingSafeEqual(Buffer.from(state), Buffer.from(saved))) return back("expired");
  try {
    await connect(actor.id, u.searchParams.get("code") ?? "", u.searchParams.get("scope") ?? "");
  } catch (e) {
    const code = (e as Error).message;
    return back(code === "STRAVA_SCOPE" ? "scope" : code === "STRAVA_LINKED_ELSEWHERE" ? "taken" : "failed");
  }
  // Pull the last two weeks in the background.
  after(() => syncUser(actor).catch((e) => console.error("strava first sync", e)));
  return back("connected");
}
