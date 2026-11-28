import type { NextRequest } from "next/server";
import { withActor } from "@/lib/api";
import { finishSession } from "@/lib/db";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withActor((actor) => finishSession(actor, id));
}
