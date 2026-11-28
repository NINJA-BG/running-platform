import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/config";

export type Profile = {
  user_id: string;
  username: string | null;
  display_name: string;
  gender: string | null;
  birth_date: string | null;
  avatar_url: string | null;
  bio: string | null;
  city: string | null;
  weight_kg: number | null;
  height_cm: number | null;
  is_public: boolean;
  show_on_leaderboard: boolean;
  trim_route: boolean;
  allow_follow: boolean;
};

export type CurrentUser = {
  id: string;
  email: string;
  role: "runner" | "admin";
  status: "active" | "suspended";
  profile: Profile;
  orgs: { id: string; name: string; status: string; member_role: string }[];
};

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  await connection(); // always per-request: depends on the signed-in user
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const [{ data: u }, { data: p }, { data: m }] = await Promise.all([
    supabase.from("users").select("id,email,role,status").eq("id", auth.user.id).maybeSingle(),
    supabase.from("user_profiles").select("*").eq("user_id", auth.user.id).maybeSingle(),
    supabase.from("organizer_members").select("member_role, organizers(id,name,status)").eq("user_id", auth.user.id),
  ]);
  if (!u || !p) return null;
  type MemberRow = { member_role: string; organizers: { id: string; name: string; status: string } | null };
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    status: u.status,
    profile: p as Profile,
    orgs: ((m ?? []) as unknown as MemberRow[])
      .filter((r) => r.organizers)
      .map((r) => ({ ...(r.organizers as { id: string; name: string; status: string }), member_role: r.member_role })),
  };
});

export async function requireUser(next = "/app") {
  await connection();
  if (!isSupabaseConfigured()) redirect("/setup");
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (user.status === "suspended") redirect("/suspended");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser("/admin");
  if (user.role !== "admin") redirect("/app");
  return user;
}

export async function requireOrgMember(orgId: string) {
  const user = await requireUser(`/org/${orgId}`);
  const org = user.orgs.find((o) => o.id === orgId);
  if (!org && user.role !== "admin") redirect("/org");
  return { user, org };
}
