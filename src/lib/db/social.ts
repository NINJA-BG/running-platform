import "server-only";
import type { Query } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { C, col, ref, getDoc, list, count, listIn, newId, nowIso, fail, pairId, type WithId } from "./core";
import { getProfile, isFriend, notify, profileMap, profileByUsername, type Actor } from "./users";
import { genCode } from "@/lib/run-engine";
import { monthDistance } from "./runs";
import { ACTIVE_STATUSES, type Appointment, type EventDoc, type Follow, type GroupMember, type GroupRun, type Invite, type NotificationDoc, type Organizer, type Profile, type RaceResult, type Registration, type RunSession, type UserDoc } from "./types";

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", ...opts }).format(new Date(iso));
const hm = (iso: string) => fmt(iso, { hour: "2-digit", minute: "2-digit", hour12: false });
const dmhm = (iso: string) => fmt(iso, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

// ---------- follows ----------
export async function follow(actor: Actor, target: string) {
  if (target === actor.id) fail("FORBIDDEN");
  const p = await getProfile(target);
  if (!p) fail("USER_NOT_FOUND");
  if (!p!.allow_follow) fail("FOLLOW_NOT_ALLOWED");
  const r = ref(C.follows, pairId(actor.id, target));
  if ((await r.get()).exists) return;
  await r.set({ follower_id: actor.id, followee_id: target, created_at: nowIso() } satisfies Follow);
  const me = await getProfile(actor.id);
  const mutual = (await ref(C.follows, pairId(target, actor.id)).get()).exists;
  await notify(target, "follow", `${me?.display_name ?? "มีคน"} เริ่มติดตามคุณ`, mutual ? "ตอนนี้คุณเป็นเพื่อนกันแล้ว ชวนวิ่งได้" : "แตะเพื่อติดตามกลับ",
    me?.username ? `/u/${me.username}` : "/app/friends", { user_id: actor.id });
}
export async function unfollow(actor: Actor, target: string) {
  await ref(C.follows, pairId(actor.id, target)).delete();
}

export async function followLists(uid: string) {
  const [following, followers] = await Promise.all([
    list<Follow>(col(C.follows).where("follower_id", "==", uid)),
    list<Follow>(col(C.follows).where("followee_id", "==", uid)),
  ]);
  const profiles = await profileMap([...following.map((f) => f.followee_id), ...followers.map((f) => f.follower_id)]);
  const followingIds = new Set(following.map((f) => f.followee_id));
  const followerIds = new Set(followers.map((f) => f.follower_id));
  const friends = [...followingIds].filter((id) => followerIds.has(id));
  return {
    following: following.map((f) => profiles.get(f.followee_id)).filter(Boolean) as WithId<Profile>[],
    followers: followers.map((f) => profiles.get(f.follower_id)).filter(Boolean) as WithId<Profile>[],
    friends: friends.map((id) => profiles.get(id)).filter(Boolean) as WithId<Profile>[],
    followingIds, followerIds,
  };
}

// Public profile page data; null when the viewer may not see it.
export async function publicProfile(viewer: Actor | null, username: string) {
  const p = await profileByUsername(username);
  if (!p) return null;
  const self = viewer?.id === p.id;
  const friend = await isFriend(viewer?.id, p.id);
  if (!(p.is_public || self || friend)) return { profile: p, hidden: true as const };
  const [followers, following, month, iFollow, followsMe] = await Promise.all([
    count(col(C.follows).where("followee_id", "==", p.id)),
    count(col(C.follows).where("follower_id", "==", p.id)),
    monthDistance(p.id),
    viewer ? ref(C.follows, pairId(viewer.id, p.id)).get().then((s) => s.exists) : false,
    viewer ? ref(C.follows, pairId(p.id, viewer.id)).get().then((s) => s.exists) : false,
  ]);
  return { profile: p, hidden: false as const, self, friend, stats: { followers, following, month_distance_m: month, i_follow: iFollow, follows_me: followsMe } };
}

export async function suggestPeople(uid: string, limit = 20) {
  const reasons = new Map<string, string>();
  const add = (id: string, why: string) => { if (id !== uid && !reasons.has(id)) reasons.set(id, why); };
  const myRegs = await list<Registration>(col(C.registrations).where("user_id", "==", uid));
  if (myRegs.length) {
    const others = await listIn<Registration>(C.registrations, "event_id", myRegs.map((r) => r.event_id).slice(0, 30));
    others.forEach((r) => add(r.user_id, "ร่วมงานเดียวกัน"));
  }
  const myGroups = await list<GroupMember>(col(C.groupMembers).where("user_id", "==", uid));
  if (myGroups.length) {
    const others = await listIn<GroupMember>(C.groupMembers, "group_id", myGroups.map((g) => g.group_id).slice(0, 30));
    others.forEach((m) => add(m.user_id, "อยู่กลุ่มวิ่งเดียวกัน"));
  }
  const following = await list<Follow>(col(C.follows).where("follower_id", "==", uid));
  if (following.length) {
    const fof = await listIn<Follow>(C.follows, "follower_id", following.map((f) => f.followee_id).slice(0, 30));
    fof.forEach((f) => add(f.followee_id, "เพื่อนของเพื่อน"));
  }
  const already = new Set(following.map((f) => f.followee_id));
  const ids = [...reasons.keys()].filter((id) => !already.has(id)).slice(0, 200);
  const profiles = await profileMap(ids);
  return ids
    .map((id) => profiles.get(id))
    .filter((p): p is WithId<Profile> => Boolean(p && p.is_public && p.allow_follow))
    .slice(0, Math.min(Math.max(limit, 1), 50))
    .map((p) => ({ user_id: p.id, display_name: p.display_name, username: p.username, avatar_url: p.avatar_url, reason: reasons.get(p.id)! }));
}

export async function searchPeople(q: string, limit = 20) {
  const term = q.trim().toLowerCase().replace(/^@/, "");
  if (term.length < 2) return [];
  const rows = await list<Profile>(col(C.profiles).where("username", ">=", term).where("username", "<=", term + "").limit(limit));
  return rows.filter((p) => p.is_public);
}

// ---------- groups ----------
export async function createGroup(actor: Actor, input: { name: string; start_at: string; mode: GroupRun["mode"]; target_m: number | null; meeting_point: string | null }) {
  if (Date.parse(input.start_at) < Date.now() - 3600e3) fail("START_IN_PAST");
  const id = newId();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = genCode(4);
    const ok = await db().runTransaction(async (tx) => {
      const cRef = ref(C.groupCodes, code);
      if ((await tx.get(cRef)).exists) return false;
      const now = nowIso();
      tx.set(cRef, { group_id: id });
      tx.set(ref(C.groups, id), {
        owner_id: actor.id, name: input.name.trim(), code, start_at: input.start_at, mode: input.mode, target_m: input.target_m,
        meeting_point: input.meeting_point?.trim() || null, reminded_24h: false, reminded_30m: false, created_at: now,
      } satisfies GroupRun);
      tx.set(ref(C.groupMembers, pairId(id, actor.id)), { group_id: id, user_id: actor.id, joined_at: now } satisfies GroupMember);
      return true;
    });
    if (ok) return { id, code };
  }
  fail("TRY_AGAIN");
}

export const getGroup = (id: string) => getDoc<GroupRun>(C.groups, id);

export async function findGroupByCode(code: string) {
  const c = await getDoc<{ group_id: string }>(C.groupCodes, code.trim().toUpperCase());
  if (!c) return null;
  const g = await getGroup(c.group_id);
  if (!g) return null;
  const [owner, members] = await Promise.all([getProfile(g.owner_id), count(col(C.groupMembers).where("group_id", "==", g.id))]);
  return { ...g, owner_name: owner?.display_name ?? "นักวิ่ง", members };
}

export async function joinGroup(actor: Actor, code: string) {
  const g = await findGroupByCode(code);
  if (!g) fail("GROUP_NOT_FOUND");
  const r = ref(C.groupMembers, pairId(g!.id, actor.id));
  if (!(await r.get()).exists) {
    await r.set({ group_id: g!.id, user_id: actor.id, joined_at: nowIso() } satisfies GroupMember);
    if (g!.owner_id !== actor.id) {
      const me = await getProfile(actor.id);
      await notify(g!.owner_id, "invite", `${me?.display_name ?? "มีคน"} เข้าร่วมกลุ่มของคุณ`, g!.name, `/app/groups/${g!.id}`);
    }
  }
  return g!.id;
}

export async function leaveGroup(actor: Actor, groupId: string) {
  await ref(C.groupMembers, pairId(groupId, actor.id)).delete();
}

export const isGroupMember = async (uid: string, groupId: string) => (await ref(C.groupMembers, pairId(groupId, uid)).get()).exists;

export async function myGroups(uid: string) {
  const ms = await list<GroupMember>(col(C.groupMembers).where("user_id", "==", uid));
  const groups = (await Promise.all(ms.map((m) => getGroup(m.group_id)))).filter(Boolean) as WithId<GroupRun>[];
  const counts = await Promise.all(groups.map((g) => count(col(C.groupMembers).where("group_id", "==", g.id))));
  return groups.map((g, i) => ({ ...g, members: counts[i] })).sort((a, b) => b.start_at.localeCompare(a.start_at));
}

// ---------- appointments ----------
export async function createAppointment(actor: Actor, a: Pick<Appointment, "title" | "start_at" | "target_m" | "location" | "visibility">, invitees: string[]) {
  const id = newId();
  await ref(C.appointments, id).set({ ...a, owner_id: actor.id, group_id: null, reminded_24h: false, reminded_30m: false, created_at: nowIso() } satisfies Appointment);
  const me = await getProfile(actor.id);
  let sent = 0, failed = 0;
  for (const u of [...new Set(invitees)]) {
    if (u === actor.id || !(await isFriend(actor.id, u))) { failed++; continue; }
    await ref(C.invites, pairId(id, u)).set({ appointment_id: id, user_id: u, owner_id: actor.id, status: "invited", created_at: nowIso() } satisfies Invite);
    await notify(u, "invite", `${me?.display_name ?? "เพื่อน"} ชวนคุณวิ่ง`, `${a.title} · ${dmhm(a.start_at)}${a.location ? ` · ${a.location}` : ""}`, "/app/calendar", { appointment_id: id });
    sent++;
  }
  return { id, sent, failed };
}

export async function deleteAppointment(actor: Actor, id: string) {
  const a = await getDoc<Appointment>(C.appointments, id);
  if (!a || a.owner_id !== actor.id) fail("FORBIDDEN");
  const inv = await col(C.invites).where("appointment_id", "==", id).get();
  const batch = db().batch();
  inv.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(ref(C.appointments, id));
  await batch.commit();
}

export async function respondInvite(actor: Actor, appointmentId: string, status: "accepted" | "declined") {
  const r = ref(C.invites, pairId(appointmentId, actor.id));
  if (!(await r.get()).exists) fail("NOT_FOUND");
  await r.update({ status });
}

// Appointments the user owns or is invited to, with invite lists.
export async function myAppointments(uid: string, fromIso: string, toIso: string) {
  const [own, invited] = await Promise.all([
    list<Appointment>(col(C.appointments).where("owner_id", "==", uid)),
    list<Invite>(col(C.invites).where("user_id", "==", uid)),
  ]);
  const invitedAppts = (await Promise.all(invited.map((i) => getDoc<Appointment>(C.appointments, i.appointment_id)))).filter(Boolean) as WithId<Appointment>[];
  const all = [...own, ...invitedAppts].filter((a) => a.start_at >= fromIso && a.start_at < toIso);
  const invites = all.length ? await listIn<Invite>(C.invites, "appointment_id", all.map((a) => a.id)) : [];
  const profiles = await profileMap([...all.map((a) => a.owner_id), ...invites.map((i) => i.user_id)]);
  return all
    .map((a) => ({
      ...a,
      owner: profiles.get(a.owner_id) ?? null,
      invites: invites.filter((i) => i.appointment_id === a.id).map((i) => ({ ...i, profile: profiles.get(i.user_id) ?? null })),
      my_invite: invited.find((i) => i.appointment_id === a.id) ?? null,
    }))
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
}

// Calendar feed for one user (.ics): own + accepted/invited appointments and group runs.
export async function calendarFeed(uid: string) {
  const from = new Date(Date.now() - 30 * 86400e3).toISOString();
  const to = new Date(Date.now() + 365 * 86400e3).toISOString();
  const appts = (await myAppointments(uid, from, to)).filter((a) => a.owner_id === uid || a.my_invite?.status !== "declined");
  const groups = (await myGroups(uid)).filter((g) => g.start_at >= from);
  return { appts, groups };
}

// ---------- reminders (cron) ----------
export async function sendReminders(now = Date.now()) {
  let n = 0;
  const iso = (ms: number) => new Date(ms).toISOString();
  const in24a = iso(now + 23 * 3600e3), in24b = iso(now + 24 * 3600e3), nowS = iso(now), in30 = iso(now + 30 * 60e3);

  const appts = await list<Appointment>(col(C.appointments).where("start_at", ">=", nowS).where("start_at", "<=", in24b));
  for (const a of appts) {
    const inv = await list<Invite>(col(C.invites).where("appointment_id", "==", a.id));
    const people = [a.owner_id, ...inv.filter((i) => i.status !== "declined").map((i) => i.user_id)];
    if (!a.reminded_30m && a.start_at <= in30) {
      for (const u of people) { await notify(u, "appointment", "อีกไม่ถึง 30 นาทีถึงเวลานัดวิ่ง", a.title + (a.location ? ` · ${a.location}` : ""), "/app/calendar"); n++; }
      await ref(C.appointments, a.id).update({ reminded_30m: true, reminded_24h: true });
    } else if (!a.reminded_24h && a.start_at >= in24a) {
      for (const u of people) { await notify(u, "appointment", "พรุ่งนี้มีนัดวิ่ง", `${a.title} · ${hm(a.start_at)}${a.location ? ` · ${a.location}` : ""}`, "/app/calendar"); n++; }
      await ref(C.appointments, a.id).update({ reminded_24h: true });
    }
  }

  const groups = await list<GroupRun>(col(C.groups).where("start_at", ">=", nowS).where("start_at", "<=", in24b));
  for (const g of groups) {
    const ms = await list<GroupMember>(col(C.groupMembers).where("group_id", "==", g.id));
    if (!g.reminded_30m && g.start_at <= in30) {
      for (const m of ms) { await notify(m.user_id, "appointment", "อีกไม่ถึง 30 นาทีถึงเวลาวิ่งกลุ่ม", g.name + (g.meeting_point ? ` · ${g.meeting_point}` : ""), `/app/groups/${g.id}`); n++; }
      await ref(C.groups, g.id).update({ reminded_30m: true, reminded_24h: true });
    } else if (!g.reminded_24h && g.start_at >= in24a) {
      for (const m of ms) { await notify(m.user_id, "appointment", "พรุ่งนี้วิ่งกลุ่ม", `${g.name} · ${hm(g.start_at)}${g.meeting_point ? ` · ${g.meeting_point}` : ""}`, `/app/groups/${g.id}`); n++; }
      await ref(C.groups, g.id).update({ reminded_24h: true });
    }
  }

  // Events closing within 24 hours where the runner has not finished.
  const events = (await list<EventDoc>(col(C.events).where("status", "in", ACTIVE_STATUSES))).filter((e) => e.end_at >= nowS && e.end_at <= in24b);
  for (const e of events) {
    const regs = (await list<Registration>(col(C.registrations).where("event_id", "==", e.id))).filter((r) => r.status === "registered");
    for (const r of regs) {
      const res = await getDoc<RaceResult>(C.results, r.id);
      if (res?.completed) continue;
      const already = await count(col(C.notifications).where("user_id", "==", r.user_id).where("data.registration_id", "==", r.id).limit(1));
      if (already) continue;
      const target = e.distances.find((d) => d.id === r.distance_id)?.distance_m ?? 0;
      const left = Math.max(target - (res?.distance_m ?? 0), 0) / 1000;
      await notify(r.user_id, "due", `ใกล้ปิดส่งผล: ${e.name}`, `เหลือไม่ถึง 24 ชม. ยังขาด ${left.toFixed(1)} กม.`, `/app/run?registration=${r.id}`, { registration_id: r.id });
      n++;
    }
  }
  return n;
}

// ---------- dashboards ----------
export async function adminStats() {
  const weekAgo = new Date(Date.now() - 7 * 86400e3).toISOString();
  const c = (q: Query) => count(q);
  const [users, runners, orgs, orgsPending, events, eventsActive, eventsPending, regs, sessions, sessions7, resultsPending] = await Promise.all([
    c(col(C.users)), c(col(C.users).where("role", "==", "runner")),
    c(col(C.organizers).where("status", "==", "approved")), c(col(C.organizers).where("status", "==", "pending")),
    c(col(C.events)), c(col(C.events).where("status", "in", ACTIVE_STATUSES)), c(col(C.events).where("status", "==", "pending_approval")),
    c(col(C.registrations).where("status", "==", "registered")),
    c(col(C.sessions).where("status", "==", "finished")),
    c(col(C.sessions).where("status", "==", "finished").where("started_at", ">", weekAgo)),
    c(col(C.results).where("status", "==", "pending")),
  ]);
  return { users, runners, organizers: orgs, organizers_pending: orgsPending, events, events_active: eventsActive, events_pending: eventsPending, registrations: regs, sessions, sessions_7d: sessions7, results_pending: resultsPending };
}

export async function organizerStats(orgId: string) {
  const events = await list<EventDoc>(col(C.events).where("organizer_id", "==", orgId));
  const ids = events.map((e) => e.id);
  const regs = ids.length ? (await listIn<Registration>(C.registrations, "event_id", ids)).filter((r) => r.status === "registered") : [];
  const results = ids.length ? await listIn<RaceResult>(C.results, "event_id", ids) : [];
  const sessions = ids.length ? (await listIn<RunSession>(C.sessions, "event_id", ids)).filter((s) => s.status === "finished") : [];
  const ran = new Set(sessions.map((s) => s.registration_id));
  return {
    events: events.length,
    events_open: events.filter((e) => ACTIVE_STATUSES.includes(e.status)).length,
    events_draft: events.filter((e) => e.status === "draft").length,
    events_pending: events.filter((e) => e.status === "pending_approval").length,
    registrations: regs.length,
    participants: new Set(regs.filter((r) => ran.has(r.id)).map((r) => r.user_id)).size,
    finishers: results.filter((r) => r.completed && r.status === "verified").length,
    flagged: results.filter((r) => r.status === "pending").length,
  };
}

export async function auditLog(limit = 200, offset = 0) {
  const rows = await list<{ actor_id: string | null; action: string; entity: string; entity_id: string; detail: Record<string, unknown>; created_at: string }>(
    col(C.audit).orderBy("created_at", "desc").limit(limit + offset),
  ).then((r) => r.slice(offset));
  const profiles = await profileMap(rows.map((r) => r.actor_id ?? ""));
  return rows.map((r) => ({ ...r, actor: r.actor_id ? profiles.get(r.actor_id) ?? null : null }));
}

// PDPA export: everything we keep about one person.
export async function exportUserData(uid: string) {
  const by = <T,>(name: string, field = "user_id") => list<T>(col(name).where(field, "==", uid));
  const [user, profile, prefs, consents, regs, sessions, results, photos, follows, followers, appts, invites, notifications] = await Promise.all([
    getDoc<UserDoc>(C.users, uid), getProfile(uid), getDoc(C.prefs, uid), by(C.consents), by<Registration>(C.registrations),
    by<RunSession>(C.sessions), by<RaceResult>(C.results), by(C.photos), by(C.follows, "follower_id"), by(C.follows, "followee_id"),
    by(C.appointments, "owner_id"), by(C.invites), by<NotificationDoc>(C.notifications),
  ]);
  return { exported_at: nowIso(), user, profile, prefs, consents, registrations: regs, sessions, results, photos, following: follows, followers, appointments: appts, invites, notifications };
}

export type { Organizer };
