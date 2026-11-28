import { NextResponse } from "next/server";
import { isFirebaseConfigured } from "@/lib/config";
import { webConfig } from "@/lib/firebase/admin";

// Public web-app config (the same values every Firebase web app ships to browsers).
export async function GET() {
  if (!isFirebaseConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  try {
    const cfg = await webConfig();
    return NextResponse.json(cfg, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "WEB_CONFIG_UNAVAILABLE" }, { status: 503 });
  }
}
