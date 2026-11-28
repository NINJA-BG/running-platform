import { NextResponse } from "next/server";
import { withActor } from "@/lib/api";
import { exportUserData } from "@/lib/db";

// PDPA: the signed-in runner downloads everything stored about them.
export async function GET() {
  return withActor(async (actor) => {
    const body = await exportUserData(actor.id);
    return new NextResponse(JSON.stringify(body, null, 2), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="my-running-data-${new Date().toISOString().slice(0, 10)}.json"` },
    });
  });
}
