import "server-only";
import { createClient } from "@supabase/supabase-js";
import { config } from "@/lib/config";

// Service-role client. Bypasses RLS: use only in trusted server code (push dispatch).
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!config.supabaseUrl || !key) return null;
  return createClient(config.supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
