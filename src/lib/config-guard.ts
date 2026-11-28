import { redirect } from "next/navigation";
import { isFirebaseConfigured } from "@/lib/config";

export function requireConfigured() {
  if (!isFirebaseConfigured()) redirect("/setup");
}
