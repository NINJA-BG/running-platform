import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { adminAuth } from "@/lib/firebase/admin";
import { SESSION_COOKIE } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const store = await cookies();
  const cookie = store.get(SESSION_COOKIE)?.value;
  if (cookie) {
    try {
      const d = await adminAuth().verifySessionCookie(cookie);
      await adminAuth().revokeRefreshTokens(d.sub);
    } catch {}
  }
  const res = NextResponse.redirect(new URL("/?signedout=1", request.url), { status: 303 });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
