import "server-only";
import { NextResponse } from "next/server";
import { isFirebaseConfigured } from "@/lib/config";
import { apiActor } from "@/lib/auth";
import { AppError, type Actor } from "@/lib/db";

// Wraps a route handler: config check, sign-in check, and AppError -> JSON { error: CODE }.
export async function withActor(fn: (actor: Actor) => Promise<unknown>) {
  if (!isFirebaseConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  const actor = await apiActor();
  if (!actor) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  try {
    const out = await fn(actor);
    return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.code }, { status: e.code === "FORBIDDEN" ? 403 : 400 });
    console.error(e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
