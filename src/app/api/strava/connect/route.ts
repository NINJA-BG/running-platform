import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { apiActor } from "@/lib/auth";
import { stravaConfigured } from "@/lib/config";
import { authorizeUrl } from "@/lib/strava";
import { absoluteUrl } from "@/lib/qr";

// Sends the runner to Strava to approve read access to their activities.
export async function GET(req: NextRequest) {
  const actor = await apiActor();
  if (!actor) return NextResponse.redirect(new URL("/login?next=/app/me", req.url));
  if (!stravaConfigured()) return NextResponse.redirect(new URL("/app/me/connections?strava=not_configured", req.url));
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(authorizeUrl(await absoluteUrl("/api/strava/callback"), state));
  res.cookies.set("strava_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/strava", maxAge: 600 });
  return res;
}
