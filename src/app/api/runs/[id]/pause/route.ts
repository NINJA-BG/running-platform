import type { NextRequest } from "next/server";
import { withActor } from "@/lib/api";
import { setPaused } from "@/lib/db";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { paused?: boolean };
  return withActor(async (actor) => { await setPaused(actor, id, Boolean(body.paused)); return { ok: true }; });
}
