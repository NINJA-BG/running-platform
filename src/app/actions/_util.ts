import "server-only";
import { redirect } from "next/navigation";
import { requireUser, actorOf } from "@/lib/auth";

export async function me(next = "/app") {
  const user = await requireUser(next);
  return { user, actor: { ...actorOf(user), suspended: user.status === "suspended" } };
}

export function back(path: string, key: "ok" | "error", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`);
}

// Only allow redirects to our own pages.
export const safePath = (v: unknown, fallback: string) => {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
};
