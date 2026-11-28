"use client";
import { createBrowserClient } from "@supabase/ssr";
import { config } from "@/lib/config";

let client: ReturnType<typeof createBrowserClient> | null = null;

export function getBrowserClient() {
  if (!client) client = createBrowserClient(config.supabaseUrl, config.supabaseAnonKey);
  return client;
}
