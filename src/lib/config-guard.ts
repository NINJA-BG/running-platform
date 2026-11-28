import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/config";

export function requireConfigured() {
  if (!isSupabaseConfigured()) redirect("/setup");
}
