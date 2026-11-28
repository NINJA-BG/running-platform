import type { NextRequest } from "next/server";
import { withActor } from "@/lib/api";
import { ingestBatch } from "@/lib/db";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { points?: unknown } | null;
  return withActor((actor) => ingestBatch(actor, id, body?.points));
}
