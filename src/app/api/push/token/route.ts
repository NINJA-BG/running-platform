import type { NextRequest } from "next/server";
import { withActor } from "@/lib/api";
import { deletePushToken, savePushToken } from "@/lib/db";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  return withActor(async (actor) => {
    if (!body.token || body.token.length > 4096) return { error: "BAD_REQUEST" };
    await savePushToken(actor.id, body.token, req.headers.get("user-agent"));
    return { ok: true };
  });
}

export async function DELETE(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  return withActor(async (actor) => {
    if (body.token) await deletePushToken(actor.id, body.token);
    return { ok: true };
  });
}
