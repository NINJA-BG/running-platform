import { NextResponse, type NextRequest } from "next/server";
import { adminAuth } from "@/lib/firebase/admin";
import { isFirebaseConfigured } from "@/lib/config";
import { ensureUser } from "@/lib/db/users";
import { SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";

// Exchange a fresh Firebase ID token for an httpOnly session cookie.
export async function POST(request: NextRequest) {
  if (!isFirebaseConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  const body = (await request.json().catch(() => ({}))) as { idToken?: string; displayName?: string };
  if (!body.idToken) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  let step = "verify";
  try {
    const decoded = await adminAuth().verifyIdToken(body.idToken, true);
    if (Date.now() / 1000 - decoded.auth_time > 5 * 60) return NextResponse.json({ error: "RECENT_SIGNIN_REQUIRED" }, { status: 401 });
    step = "profile";
    await ensureUser(decoded.uid, decoded.email ?? "", body.displayName ?? decoded.name ?? null);
    step = "cookie";
    const expiresIn = SESSION_DAYS * 24 * 3600 * 1000;
    const cookie = await adminAuth().createSessionCookie(body.idToken, { expiresIn });
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, cookie, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: expiresIn / 1000 });
    return res;
  } catch (e) {
    console.error("session", step, e);
    return NextResponse.json({ error: step === "verify" ? "INVALID_TOKEN" : `SESSION_${step.toUpperCase()}` }, { status: step === "verify" ? 401 : 500 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
