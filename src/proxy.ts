import { NextResponse, type NextRequest } from "next/server";

const PROTECTED = ["/app", "/org", "/admin"];

// Fast check only: is there a session cookie at all? The cookie is verified with Firebase in every page (requireUser).
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isProtected = PROTECTED.some((p) => path === p || path.startsWith(p + "/"));
  const headers = new Headers(request.headers);
  headers.set("x-pathname", path);

  const configured = Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
  if (!configured) {
    if (isProtected) return NextResponse.redirect(new URL("/setup", request.url));
    return NextResponse.next({ request: { headers } });
  }
  if (isProtected && !request.cookies.get("__session")) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(login);
  }
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|firebase-messaging-sw.js|manifest.webmanifest|icons/|.*\\.(?:png|jpg|jpeg|svg|webp)$).*)"],
};
