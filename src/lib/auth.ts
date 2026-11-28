import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { adminAuth } from "@/lib/firebase/admin";
import { isFirebaseConfigured } from "@/lib/config";
import { getProfile, getUserDoc, type Actor } from "@/lib/db/users";
import { membershipsOf } from "@/lib/db/events";
import type { Profile } from "@/lib/db/types";

export type { Profile };
export const SESSION_COOKIE = "__session";
export const SESSION_DAYS = 14;

export type CurrentUser = {
  id: string;
  email: string;
  role: "runner" | "admin";
  status: "active" | "suspended";
  profile: Profile;
  orgs: { id: string; name: string; status: string; member_role: string }[];
};

export const verifiedUid = cache(async (): Promise<string | null> => {
  await connection();
  if (!isFirebaseConfigured()) return null;
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!cookie) return null;
  try {
    // Signature + expiry are checked locally (fast). Suspended accounts are blocked by the
    // status in Firestore, and sign-out revokes refresh tokens, so no extra call to Google here.
    const decoded = await adminAuth().verifySessionCookie(cookie, false);
    return decoded.uid;
  } catch {
    return null;
  }
});

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const uid = await verifiedUid();
  if (!uid) return null;
  const [u, p, orgs] = await Promise.all([getUserDoc(uid), getProfile(uid), membershipsOf(uid)]);
  if (!u || !p) return null;
  return { id: uid, email: u.email, role: u.role, status: u.status, profile: p, orgs };
});

export const actorOf = (u: CurrentUser): Actor => ({ id: u.id, role: u.role });

export async function getActor(): Promise<Actor | null> {
  const u = await getCurrentUser();
  return u && u.status === "active" ? actorOf(u) : null;
}

export async function requireUser(next = "/app") {
  await connection();
  if (!isFirebaseConfigured()) redirect("/setup");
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

// For route handlers: returns the actor or null (caller answers 401).
export async function apiActor(): Promise<Actor | null> {
  const u = await getCurrentUser();
  if (!u || u.status !== "active") return null;
  return actorOf(u);
}
