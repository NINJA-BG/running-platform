import "server-only";
import { createHash } from "node:crypto";
import { C, col, ref, getDoc, list, count, nowIso, fail, audit, pairId, getMany, type WithId } from "./core";
import { db } from "@/lib/firebase/admin";
import { DEFAULT_PREFS, type NotifType, type NotificationDoc, type Prefs, type Profile, type PushToken, type UserDoc } from "./types";
import { sendPush, inQuietHours, VIBRATE } from "@/lib/push";

export type Actor = { id: string; role: "runner" | "admin" };

// Called after every sign-in: creates the user documents the first time.
export async function ensureUser(uid: string, rawEmail: string, displayName?: string | null) {
  const email = rawEmail.trim().toLowerCase();
  const uRef = ref(C.users, uid);
  await db().runTransaction(async (tx) => {
    const u = await tx.get(uRef);
    if (u.exists) {
      if (email && (u.data() as UserDoc).email !== email) tx.update(uRef, { email });
      return;
    }
    const now = nowIso();
    const name = (displayName ?? "").trim().slice(0, 80) || (email.split("@")[0] || "นักวิ่ง");
    tx.set(uRef, { email, role: "runner", status: "active", created_at: now } satisfies UserDoc);
    tx.set(ref(C.profiles, uid), {
      user_id: uid, username: null, display_name: name, gender: null, birth_date: null, avatar_url: null, bio: null, city: null,
      weight_kg: null, height_cm: null, is_public: true, show_on_leaderboard: true, trim_route: true, allow_follow: true, updated_at: now,
    } satisfies Profile);
    tx.set(ref(C.prefs, uid), DEFAULT_PREFS);
    tx.set(col(C.consents).doc(), { user_id: uid, consent_type: "terms", version: "1.0", granted_at: now, revoked_at: null });
  });
}

export const getUserDoc = (uid: string) => getDoc<UserDoc>(C.users, uid);
export const getProfile = (uid: string) => getDoc<Profile>(C.profiles, uid);
export const profilesByIds = (ids: string[]) => getMany<Profile>(C.profiles, ids);
export async function profileMap(ids: string[]) {
  return new Map((await profilesByIds(ids)).map((p) => [p.id, p]));
}

export async function getPrefs(uid: string): Promise<Prefs> {
  const p = await getDoc<Prefs>(C.prefs, uid);
  return { ...DEFAULT_PREFS, ...(p ?? {}) };
}

export async function profileByUsername(username: string) {
  const u = await getDoc<{ user_id: string }>(C.usernames, username.toLowerCase());
  return u ? getProfile(u.user_id) : null;
}

export type ProfilePatch = Partial<Pick<Profile, "display_name" | "username" | "gender" | "birth_date" | "city" | "bio" | "weight_kg" | "height_cm" | "avatar_url" | "is_public" | "show_on_leaderboard" | "trim_route" | "allow_follow" | "widget_public">>;

export async function updateProfile(uid: string, patch: ProfilePatch) {
  const pRef = ref(C.profiles, uid);
  await db().runTransaction(async (tx) => {
    const cur = await tx.get(pRef);
    if (!cur.exists) fail("NOT_FOUND");
    const old = (cur.data() as Profile).username;
    const next = patch.username === undefined ? old : patch.username;
    let newRef = null;
    if (next && next !== old) {
      newRef = ref(C.usernames, next);
      const taken = await tx.get(newRef);
      if (taken.exists && (taken.data() as { user_id: string }).user_id !== uid) fail("USERNAME_TAKEN");
    }
    if (next !== old) {
      if (old) tx.delete(ref(C.usernames, old));
      if (newRef) tx.set(newRef, { user_id: uid });
    }
    tx.update(pRef, { ...patch, updated_at: nowIso() });
  });
  if (patch.show_on_leaderboard !== undefined) {
    if (patch.show_on_leaderboard) {
      await col(C.consents).add({ user_id: uid, consent_type: "leaderboard", version: "1.0", granted_at: nowIso(), revoked_at: null });
    } else {
      const open = await col(C.consents).where("user_id", "==", uid).where("consent_type", "==", "leaderboard").where("revoked_at", "==", null).get();
      await Promise.all(open.docs.map((d) => d.ref.update({ revoked_at: nowIso() })));
    }
  }
}

export async function setPref(uid: string, key: keyof Prefs, value: boolean) {
  await ref(C.prefs, uid).set({ [key]: value }, { merge: true });
}

export async function addConsents(uid: string, types: string[]) {
  const existing = await list<{ consent_type: string }>(col(C.consents).where("user_id", "==", uid).where("revoked_at", "==", null));
  const have = new Set(existing.map((c) => c.consent_type));
  const now = nowIso();
  await Promise.all(types.filter((t) => !have.has(t)).map((t) => col(C.consents).add({ user_id: uid, consent_type: t, version: "1.0", granted_at: now, revoked_at: null })));
}

// Admin changes role/status. Nobody changes their own role.
export async function adminUpdateUser(actor: Actor, target: string, patch: { role?: "runner" | "admin"; status?: "active" | "suspended" }) {
  if (actor.role !== "admin") fail("FORBIDDEN");
  if (target === actor.id && patch.role) fail("CANNOT_CHANGE_OWN_ROLE");
  const u = await getUserDoc(target);
  if (!u) fail("NOT_FOUND");
  const clean: Record<string, string> = {};
  if (patch.role === "runner" || patch.role === "admin") clean.role = patch.role;
  if (patch.status === "active" || patch.status === "suspended") clean.status = patch.status;
  if (!Object.keys(clean).length) return;
  await ref(C.users, target).update(clean);
  await audit(actor.id, "user.update", "users", target, { ...clean, old_role: u!.role, old_status: u!.status });
}

// ---------- notifications ----------
// Stored per user (users/{uid}/notifications) so "newest first" needs no composite index.
export const notifCol = (uid: string) => ref(C.users, uid).collection(C.notifications);

const PREF_OF: Partial<Record<NotifType, keyof Prefs>> = {
  race_new: "race_new", event_open: "event_open", due: "due", invite: "invite", follow: "follow", goal: "goal", result: "result",
};

export async function notify(uid: string, type: NotifType, title: string, body: string | null, link: string | null = null, data: Record<string, unknown> = {}) {
  const prefs = await getPrefs(uid);
  const key = PREF_OF[type];
  if (key && !prefs[key]) return;
  const now = nowIso();
  const nRef = notifCol(uid).doc();
  const doc: NotificationDoc = { user_id: uid, type, title, body, link, data, read_at: null, pushed_at: null, created_at: now };
  await nRef.set(doc);

  const quiet = prefs.quiet_hours && type !== "appointment" && inQuietHours();
  if (quiet) return;
  try {
    const tokens = await list<PushToken>(col(C.pushTokens).where("user_id", "==", uid));
    if (!tokens.length) return;
    const { sent, dead } = await sendPush(tokens.map((t) => t.token), {
      title,
      body: body ?? undefined,
      url: link ?? "/app/notifications",
      tag: `${type}-${nRef.id}`,
      vibrate: prefs.vibrate ? (type === "goal" ? VIBRATE.goal : VIBRATE.default) : [],
    });
    await Promise.all(dead.map((t) => ref(C.pushTokens, tokenId(t)).delete()));
    if (sent > 0) await nRef.update({ pushed_at: nowIso() });
  } catch (e) {
    console.error("push failed", e);
  }
}

export const tokenId = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 40);

export async function savePushToken(uid: string, token: string, ua: string | null) {
  await ref(C.pushTokens, tokenId(token)).set({ user_id: uid, token, user_agent: ua?.slice(0, 200) ?? null, created_at: nowIso() } satisfies PushToken);
}
export async function deletePushToken(uid: string, token: string) {
  const r = ref(C.pushTokens, tokenId(token));
  const cur = await getDoc<PushToken>(C.pushTokens, r.id);
  if (cur && cur.user_id === uid) await r.delete();
}
export const pushTokenCount = (uid: string) => count(col(C.pushTokens).where("user_id", "==", uid));

export async function listNotifications(uid: string, limit = 100) {
  const rows = await list<NotificationDoc>(notifCol(uid).orderBy("created_at", "desc").limit(limit));
  return rows;
}
export const unreadCount = (uid: string) => count(notifCol(uid).where("read_at", "==", null));

export async function markAllRead(uid: string) {
  const s = await notifCol(uid).where("read_at", "==", null).get();
  const now = nowIso();
  const batch = db().batch();
  s.docs.forEach((d) => batch.update(d.ref, { read_at: now }));
  await batch.commit();
}
export async function markRead(uid: string, id: string) {
  const r = notifCol(uid).doc(id);
  const n = await r.get();
  if (n.exists && !(n.data() as NotificationDoc).read_at) await r.update({ read_at: nowIso() });
}

// ---------- admin lists ----------
export async function listUsers(limit = 200): Promise<(WithId<UserDoc> & { profile: Profile | null })[]> {
  const users = await list<UserDoc>(col(C.users).orderBy("created_at", "desc").limit(limit));
  const profiles = await profileMap(users.map((u) => u.id));
  return users.map((u) => ({ ...u, profile: profiles.get(u.id) ?? null }));
}

export async function findUserByEmail(email: string) {
  const rows = await list<UserDoc>(col(C.users).where("email", "==", email.trim().toLowerCase()).limit(1));
  return rows[0] ?? null;
}

export const isFollowing = async (a: string, b: string) => (await ref(C.follows, pairId(a, b)).get()).exists;
export async function isFriend(a: string | null | undefined, b: string) {
  if (!a || a === b) return false;
  const [x, y] = await db().getAll(ref(C.follows, pairId(a, b)), ref(C.follows, pairId(b, a)));
  return x.exists && y.exists;
}
