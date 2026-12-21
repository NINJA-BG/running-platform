import { widgetFeed } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const feed = await widgetFeed(username, Date.now());
  if (!feed) return Response.json({ error: "not_shared" }, { status: 404 });
  return Response.json(feed, { headers: { "cache-control": "public, max-age=300" } });
}
