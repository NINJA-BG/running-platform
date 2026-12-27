import "server-only";
import type { Query } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { C, col, ref, getDoc, list, count, listIn, newId, nowIso, fail, pairId, type WithId } from "./core";
import { getProfile, isFriend, notify, notifCol, profileMap, profileByUsername, type Actor } from "./users";
import { genCode } from "@/lib/run-engine";
import { monthDistance } from "./runs";
import { ACTIVE_STATUSES, type Appointment, type Repeat, type EventDoc, type Follow, type GroupMember, type GroupRun, type Invite, type NotificationDoc, type Organizer, type Profile, type RaceResult, type Registration, type RunSession, type UserDoc } from "./types";

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", ...opts }).format(new Date(iso));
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

export async function setGroupPhoto(actor: Actor, id: string, url: string | null) {
  const g = await getGroup(id);
  if (!g || g.owner_id !== actor.id) fail("FORBIDDEN");
  await ref(C.groups, id).update({ photo_url: url });
  return g!.photo_url ?? null;
}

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
export const REPEAT_LIMIT: Record<Repeat, number> = { daily: 60, weekly: 52, monthly: 24 };

// Start times for a repeating appointment, in Bangkok wall-clock time (no DST in Thailand, so a fixed +7 h is exact).
// Monthly repeats on the same day of the month, or the month's last day when it is shorter.
export function occurrenceTimes(startIso: string, repeat: Repeat | null, count: number): string[] {
  if (!repeat) return [startIso];
  const n = Math.max(1, Math.min(count, REPEAT_LIMIT[repeat]));
  const local = new Date(Date.parse(startIso) + 7 * 3600e3);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(local);
    if (repeat === "daily") d.setUTCDate(local.getUTCDate() + i);
    else if (repeat === "weekly") d.setUTCDate(local.getUTCDate() + 7 * i);
    else {
      const y = local.getUTCFullYear(), m = local.getUTCMonth() + i;
      const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      d.setUTCFullYear(y, m, Math.min(local.getUTCDate(), last));
    }
    out.push(new Date(d.getTime() - 7 * 3600e3).toISOString());
  }
  return out;
}

const REPEAT_TH: Record<Repeat, string> = { daily: "ทุกวัน", weekly: "ทุกสัปดาห์", monthly: "ทุกเดือน" };

export async function createAppointment(
  actor: Actor,
  a: Pick<Appointment, "title" | "start_at" | "target_m" | "location" | "visibility"> & { run_type?: string | null; target_pace?: number | null },
  invitees: string[],
  rep: { repeat: Repeat | null; count: number } = { repeat: null, count: 1 },
) {
  const times = occurrenceTimes(a.start_at, rep.repeat, rep.count);
  const seriesId = rep.repeat && times.length > 1 ? newId() : null;
  const ids: string[] = [];
  const friends: string[] = [];
  let failed = 0;
  for (const u of [...new Set(invitees)]) {
    if (u === actor.id || !(await isFriend(actor.id, u))) failed++;
    else friends.push(u);
  }
  // Batches of ≤ 400 writes (Firestore limit 500).
  let batch = db().batch(), ops = 0;
  const flush = async () => { if (ops) { await batch.commit(); batch = db().batch(); ops = 0; } };
  for (const [i, t] of times.entries()) {
    const id = newId();
    ids.push(id);
    batch.set(ref(C.appointments, id), {
      ...a, start_at: t, owner_id: actor.id, group_id: null, reminded_24h: false, reminded_30m: false, created_at: nowIso(),
      series_id: seriesId, repeat: seriesId ? rep.repeat : null, occurrence: i + 1, occurrences: times.length,
    } satisfies Appointment);
    ops++;
    for (const u of friends) {
      batch.set(ref(C.invites, pairId(id, u)), { appointment_id: id, user_id: u, owner_id: actor.id, status: "invited", created_at: nowIso() } satisfies Invite);
      ops++;
    }
    if (ops > 400) await flush();
  }
  await flush();
  // One invitation per person for the whole series.
  const me = await getProfile(actor.id);
  const when = seriesId ? `${REPEAT_TH[rep.repeat!]} ${times.length} ครั้ง เริ่ม ${dmhm(times[0])}` : dmhm(times[0]);
  for (const u of friends) {
    await notify(u, "invite", `${me?.display_name ?? "เพื่อน"} ชวนคุณวิ่ง`, `${a.title} · ${when}${a.location ? ` · ${a.location}` : ""}`, "/app/calendar", { appointment_id: ids[0], series_id: seriesId });
  }
  return { id: ids[0], ids, seriesId, sent: friends.length, failed };
}

// ---------- run schedules ----------
// A schedule is a set of appointments over a date range. "daily" sets each date, "weekly" sets
// weekdays (0 = Sunday … 6 = Saturday), "monthly" sets days of the month (1–31; months that are
// shorter skip that day). Each row carries what to run: workout type, distance and target pace.
export type PlanRow = { key: string | number; run_type: string | null; target_m: number | null; target_pace: number | null; location?: string | null };
export const PLAN_MAX = 120;

export function planDates(kind: Repeat, fromDate: string, toDate: string, time: string, rows: PlanRow[]) {
  const [h, mi] = time.split(":").map(Number);
  const start = Date.parse(`${fromDate}T00:00:00Z`), end = Date.parse(`${toDate}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return [];
  const out: { start_at: string; row: PlanRow }[] = [];
  for (let d = start; d <= end && out.length < PLAN_MAX; d += 86400e3) {
    const day = new Date(d);
    const key = kind === "daily" ? day.toISOString().slice(0, 10) : kind === "weekly" ? day.getUTCDay() : day.getUTCDate();
    const row = rows.find((r) => String(r.key) === String(key));
    if (!row) continue;
    // Bangkok wall time → UTC.
    out.push({ start_at: new Date(d + ((h || 0) * 60 + (mi || 0)) * 60e3 - 7 * 3600e3).toISOString(), row });
  }
  return out;
}

export async function createPlan(
  actor: Actor,
  p: { title: string; location: string | null; visibility: "friends" | "public" | "crew"; kind: Repeat; from: string; to: string; time: string; rows: PlanRow[]; crew_id?: string | null },
  invitees: string[],
) {
  // Crew schedules: only the crew's owner/admins post them; members join day by day.
  if (p.crew_id) {
    const { crewMembership, canManage } = await import("./crews");
    if (!canManage(await crewMembership(p.crew_id, actor.id))) fail("FORBIDDEN");
  }
  const rows = p.rows.slice(0, 62).map((r) => ({
    key: r.key,
    run_type: r.run_type ? String(r.run_type).slice(0, 20) : null,
    target_m: Number.isFinite(Number(r.target_m)) && Number(r.target_m) >= 100 && Number(r.target_m) <= 200000 ? Math.round(Number(r.target_m)) : null,
    target_pace: Number.isFinite(Number(r.target_pace)) && Number(r.target_pace) >= 150 && Number(r.target_pace) <= 1800 ? Math.round(Number(r.target_pace)) : null,
    location: r.location ? String(r.location).trim().slice(0, 160) || null : null,
  }));
  const dates = planDates(p.kind, p.from, p.to, p.time, rows).filter((d) => Date.parse(d.start_at) > Date.now() - 3600e3);
  if (!dates.length) fail("PLAN_EMPTY");
  const friends: string[] = [];
  let failed = 0;
  for (const u of [...new Set(invitees)]) {
    if (u === actor.id || !(await isFriend(actor.id, u))) failed++;
    else friends.push(u);
  }
  const seriesId = newId();
  const ids: string[] = [];
  let batch = db().batch(), ops = 0;
  for (const [i, d] of dates.entries()) {
    const id = newId();
    ids.push(id);
    batch.set(ref(C.appointments, id), {
      title: p.title, location: d.row.location ?? p.location, visibility: p.visibility, start_at: d.start_at, target_m: d.row.target_m,
      run_type: d.row.run_type, target_pace: d.row.target_pace, crew_id: p.crew_id ?? null,
      owner_id: actor.id, group_id: null, reminded_24h: false, reminded_30m: false, created_at: nowIso(),
      series_id: seriesId, repeat: p.kind, occurrence: i + 1, occurrences: dates.length,
    } satisfies Appointment);
    ops++;
    for (const u of friends) {
      batch.set(ref(C.invites, pairId(id, u)), { appointment_id: id, user_id: u, owner_id: actor.id, status: "invited", created_at: nowIso() } satisfies Invite);
      ops++;
    }
    if (ops > 400) { await batch.commit(); batch = db().batch(); ops = 0; }
  }
  if (ops) await batch.commit();
  const me = await getProfile(actor.id);
  if (p.crew_id) {
    const { crewMembers, getCrew } = await import("./crews");
    const crew = await getCrew(p.crew_id);
    for (const m of (await crewMembers(p.crew_id)).filter((x) => x.status === "active" && x.user_id !== actor.id)) {
      await notify(m.user_id, "invite", `แก๊ง ${crew?.name ?? ""} ลงตารางวิ่งใหม่`, `${p.title} · ${dates.length} วัน · เริ่ม ${dmhm(dates[0].start_at)} กดจอยวันที่อยากวิ่ง`, `/app/crews/${p.crew_id}`, { crew_id: p.crew_id, series_id: seriesId });
    }
  }
  for (const u of friends) {
    await notify(u, "invite", `${me?.display_name ?? "เพื่อน"} ชวนคุณเข้าตารางวิ่ง`, `${p.title} · ${dates.length} วัน · ${dmhm(dates[0].start_at)} – ${dmhm(dates[dates.length - 1].start_at)}`, "/app/calendar", { appointment_id: ids[0], series_id: seriesId });
  }
  return { ids, seriesId, sent: friends.length, failed };
}

// ---------- sharing a schedule / appointment by link ----------
// The share id is the series id (or a single appointment's id): random and unguessable, so the link
// itself is the permission to view. Joining needs a signed-in account.
export async function getPlan(shareId: string) {
  let items = await list<Appointment>(col(C.appointments).where("series_id", "==", shareId));
  if (!items.length) {
    const one = await getDoc<Appointment>(C.appointments, shareId);
    if (one) items = [one];
  }
  if (!items.length) return null;
  items.sort((a, b) => a.start_at.localeCompare(b.start_at));
  const owner = await getProfile(items[0].owner_id);
  const inv = await listIn<Invite>(C.invites, "appointment_id", items.map((a) => a.id));
  const people = new Set(inv.filter((i) => i.status === "accepted").map((i) => i.user_id));
  return { items, owner, ownerId: items[0].owner_id, title: items[0].title, location: items[0].location, repeat: items[0].repeat ?? null, joined: people.size, invites: inv, crewId: items[0].crew_id ?? null };
}

// Open runs anyone can join ("ชวนกันวิ่ง"): public appointments/schedules, no approval needed.
// One card per schedule, showing its next date.
export async function listCommunityRuns(limit = 60) {
  const from = new Date(Date.now() - 3600e3).toISOString(), to = new Date(Date.now() + 120 * 86400e3).toISOString();
  const rows = (await list<Appointment>(col(C.appointments).where("start_at", ">=", from).where("start_at", "<=", to)))
    .filter((a) => a.visibility === "public" && !a.group_id)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  const bySeries = new Map<string, { next: WithId<Appointment>; days: number }>();
  for (const a of rows) {
    const k = a.series_id ?? a.id;
    const cur = bySeries.get(k);
    if (cur) cur.days++;
    else bySeries.set(k, { next: a, days: 1 });
  }
  const cards = [...bySeries.entries()].slice(0, limit);
  const profiles = await profileMap(cards.map(([, v]) => v.next.owner_id));
  const inv = cards.length ? await listIn<Invite>(C.invites, "appointment_id", cards.map(([, v]) => v.next.id)) : [];
  return cards.map(([shareId, v]) => ({
    shareId, title: v.next.title, start_at: v.next.start_at, location: v.next.location, days: v.days,
    repeat: v.next.repeat ?? null, run_type: v.next.run_type ?? null, target_m: v.next.target_m, target_pace: v.next.target_pace ?? null,
    owner: profiles.get(v.next.owner_id) ?? null,
    going: 1 + inv.filter((i) => i.appointment_id === v.next.id && i.status === "accepted").length,
  }));
}

export async function joinPlan(actor: Actor, shareId: string) {
  const p = await getPlan(shareId);
  if (!p) fail("NOT_FOUND");
  if (p!.ownerId === actor.id) return { added: 0 };
  // Crew days: open crews let you in on the way; approval crews need you to be a member first.
  if (p!.crewId) {
    const { crewMembership, joinCrew } = await import("./crews");
    const m = await crewMembership(p!.crewId, actor.id);
    if (m?.status !== "active") {
      const r = await joinCrew(actor, p!.crewId, { invited: true });
      if (r.status !== "active") fail("CREW_MEMBERS_ONLY");
    }
  }
  const now = new Date(Date.now() - 3600e3).toISOString();
  let added = 0;
  const batch = db().batch();
  for (const a of p!.items.filter((x) => x.start_at >= now)) {
    batch.set(ref(C.invites, pairId(a.id, actor.id)), { appointment_id: a.id, user_id: actor.id, owner_id: p!.ownerId, status: "accepted", created_at: nowIso() } satisfies Invite);
    added++;
  }
  if (!added) fail("PLAN_OVER");
  await batch.commit();
  const me = await getProfile(actor.id);
  await notify(p!.ownerId, "invite", `${me?.display_name ?? "นักวิ่ง"} เข้าร่วม${p!.items.length > 1 ? "ตาราง" : "นัด"}วิ่งของคุณ`, `${p!.title} · ${added} วัน`, "/app/calendar", { share_id: shareId });
  return { added };
}

export async function leavePlan(actor: Actor, shareId: string) {
  const p = await getPlan(shareId);
  if (!p) fail("NOT_FOUND");
  const now = new Date().toISOString();
  const batch = db().batch();
  for (const a of p!.items.filter((x) => x.start_at >= now)) batch.delete(ref(C.invites, pairId(a.id, actor.id)));
  await batch.commit();
}

// People who said they'd come (accepted invites) on any of these appointments.
async function goingTo(ids: string[]) {
  if (!ids.length) return [] as string[];
  const inv = await listIn<Invite>(C.invites, "appointment_id", ids);
  return [...new Set(inv.filter((i) => i.status !== "declined").map((i) => i.user_id))];
}

export type ApptPatch = Partial<Pick<Appointment, "title" | "location" | "target_m" | "run_type" | "target_pace">> & { start_at?: string; time?: string };

// Edit one day, or (scope "series") this day and every later one in the schedule.
// For a series, a new time of day ("06:30") moves each later day to that time; a new date only applies to one day.
export async function updateAppointment(actor: Actor, id: string, patch: ApptPatch, scope: "one" | "series" = "one") {
  const a = await getDoc<Appointment>(C.appointments, id);
  if (!a || a.owner_id !== actor.id) fail("FORBIDDEN");
  const targets = scope === "series" && a!.series_id
    ? (await list<Appointment>(col(C.appointments).where("series_id", "==", a!.series_id))).filter((x) => x.start_at >= a!.start_at)
    : [a!];
  const base: Partial<Appointment> = {};
  if (patch.title !== undefined) base.title = String(patch.title).trim().slice(0, 100) || a!.title;
  if (patch.location !== undefined) base.location = patch.location ? String(patch.location).trim().slice(0, 160) || null : null;
  if (patch.target_m !== undefined) base.target_m = patch.target_m && patch.target_m >= 100 && patch.target_m <= 200000 ? Math.round(patch.target_m) : null;
  if (patch.run_type !== undefined) base.run_type = patch.run_type ? String(patch.run_type).slice(0, 20) : null;
  if (patch.target_pace !== undefined) base.target_pace = patch.target_pace && patch.target_pace >= 150 && patch.target_pace <= 1800 ? Math.round(patch.target_pace) : null;
  let moved = false;
  const batch = db().batch();
  for (const t of targets) {
    const u: Partial<Appointment> = { ...base };
    if (scope === "one" && patch.start_at && patch.start_at !== t.start_at) {
      if (Date.parse(patch.start_at) < Date.now() - 3600e3) fail("PAST_TIME");
      u.start_at = patch.start_at;
    } else if (patch.time && /^\d{2}:\d{2}$/.test(patch.time)) {
      const day = new Date(Date.parse(t.start_at) + 7 * 3600e3).toISOString().slice(0, 10);
      const iso = new Date(Date.parse(`${day}T${patch.time}:00Z`) - 7 * 3600e3).toISOString();
      if (iso !== t.start_at) u.start_at = iso;
    }
    if (u.start_at) { u.reminded_24h = false; u.reminded_30m = false; u.reminded_start = false; moved = true; }
    batch.update(ref(C.appointments, t.id), u);
  }
  await batch.commit();
  const people = (await goingTo(targets.map((t) => t.id))).filter((u) => u !== actor.id);
  const me = await getProfile(actor.id);
  for (const u of people) {
    await notify(u, "appointment", `${me?.display_name ?? "ผู้ชวน"} แก้ไข${targets.length > 1 ? "ตาราง" : "นัด"}วิ่ง`, `${base.title ?? a!.title}${moved ? " · เวลาเปลี่ยน" : ""} · ${targets.length > 1 ? `${targets.length} วัน` : dmhm(targets[0].start_at)}`, `/plan/${a!.series_id ?? id}`, { appointment_id: id });
  }
  return targets.length;
}

// Delete one occurrence, or (scope "series") this and every later occurrence of the series.
export async function deleteAppointment(actor: Actor, id: string, scope: "one" | "series" = "one") {
  const a = await getDoc<Appointment>(C.appointments, id);
  if (!a || a.owner_id !== actor.id) fail("FORBIDDEN");
  const targets = scope === "series" && a!.series_id
    ? (await list<Appointment>(col(C.appointments).where("series_id", "==", a!.series_id))).filter((x) => x.start_at >= a!.start_at && x.owner_id === actor.id).map((x) => x.id)
    : [id];
  const people = (await goingTo(targets)).filter((u) => u !== actor.id);
  const me = await getProfile(actor.id);
  for (const u of people) {
    await notify(u, "appointment", `${me?.display_name ?? "ผู้ชวน"} ยกเลิก${targets.length > 1 ? "ตาราง" : "นัด"}วิ่ง`, `${a!.title}${targets.length > 1 ? ` · ${targets.length} วัน` : ` · ${dmhm(a!.start_at)}`}`, "/app/calendar", { appointment_id: id });
  }
  for (const t of targets) {
    const inv = await col(C.invites).where("appointment_id", "==", t).get();
    const batch = db().batch();
    inv.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(ref(C.appointments, t));
    await batch.commit();
  }
  return targets.length;
}

// Answering one occurrence of a series answers it and every later one (people can still change single dates).
export async function respondInvite(actor: Actor, appointmentId: string, status: "accepted" | "declined", scope: "one" | "series" = "series") {
  const r = ref(C.invites, pairId(appointmentId, actor.id));
  if (!(await r.get()).exists) fail("NOT_FOUND");
  await r.update({ status });
  const a = await getDoc<Appointment>(C.appointments, appointmentId);
  if (scope === "series" && a?.series_id) {
    const later = (await list<Appointment>(col(C.appointments).where("series_id", "==", a.series_id))).filter((x) => x.start_at > a.start_at);
    for (const x of later) {
      const ir = ref(C.invites, pairId(x.id, actor.id));
      if ((await ir.get()).exists) await ir.update({ status });
    }
  }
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
    c(col(C.sessions).where("started_at", ">", weekAgo)),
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
    by(C.appointments, "owner_id"), by(C.invites), list<NotificationDoc>(notifCol(uid)),
  ]);
  return { exported_at: nowIso(), user, profile, prefs, consents, registrations: regs, sessions, results, photos, following: follows, followers, appointments: appts, invites, notifications };
}

export type { Organizer };
