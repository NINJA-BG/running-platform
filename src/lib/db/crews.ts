import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { C, col, ref, getDoc, list, listIn, newId, nowIso, fail, pairId, type WithId } from "./core";
import { getProfile, notify, profileMap, type Actor } from "./users";
import { genCode } from "@/lib/run-engine";
import type { Appointment, Crew, CrewMember, CrewRole, Invite, RunSession } from "./types";

const memberRef = (crewId: string, userId: string) => ref(C.crewMembers, pairId(crewId, userId));

export async function getCrew(id: string) {
  return getDoc<Crew>(C.crews, id);
}
export async function crewByCode(code: string) {
  const [c] = await list<Crew>(col(C.crews).where("code", "==", code.toUpperCase()).limit(1));
  return c ?? null;
}
export async function crewMembership(crewId: string, userId: string) {
  return getDoc<CrewMember>(C.crewMembers, pairId(crewId, userId));
}
export const canManage = (m: CrewMember | null) => Boolean(m && m.status === "active" && (m.role === "owner" || m.role === "admin"));

export async function createCrew(actor: Actor, input: { name: string; description?: string | null; join_mode: "open" | "approval"; visibility?: "public" | "private"; photo_url?: string | null }) {
  const name = input.name.trim().slice(0, 60);
  if (name.length < 2) fail("CREW_NAME");
  const id = newId();
  let code = genCode(6);
  for (let i = 0; i < 5 && (await crewByCode(code)); i++) code = genCode(6);
  const batch = db().batch();
  batch.set(ref(C.crews, id), {
    name, description: input.description?.trim().slice(0, 500) || null, photo_url: input.photo_url ?? null, owner_id: actor.id, code,
    join_mode: input.join_mode === "approval" ? "approval" : "open", visibility: input.visibility === "private" ? "private" : "public", members: 1, created_at: nowIso(),
  } satisfies Crew);
  batch.set(memberRef(id, actor.id), { crew_id: id, user_id: actor.id, role: "owner", status: "active", joined_at: nowIso() } satisfies CrewMember);
  await batch.commit();
  return { id, code };
}

export async function updateCrew(actor: Actor, id: string, patch: Partial<Pick<Crew, "name" | "description" | "join_mode" | "photo_url" | "visibility">>) {
  if (!canManage(await crewMembership(id, actor.id))) fail("FORBIDDEN");
  const u: Partial<Crew> = {};
  if (patch.name !== undefined) { const n = patch.name.trim().slice(0, 60); if (n.length < 2) fail("CREW_NAME"); u.name = n; }
  if (patch.description !== undefined) u.description = patch.description?.trim().slice(0, 500) || null;
  if (patch.join_mode !== undefined) u.join_mode = patch.join_mode === "approval" ? "approval" : "open";
  if (patch.visibility !== undefined) u.visibility = patch.visibility === "private" ? "private" : "public";
  if (patch.photo_url !== undefined) u.photo_url = patch.photo_url;
  await ref(C.crews, id).update(u);
}

// Open crews: you're in right away. Approval crews: you wait until an owner/admin accepts.
/** code: the crew's invite code (from its link). invited: came through a member's shared schedule. */
export async function joinCrew(actor: Actor, id: string, via: { code?: string | null; invited?: boolean } = {}) {
  const c = await getCrew(id);
  if (!c) fail("NOT_FOUND");
  const cur = await crewMembership(id, actor.id);
  if (cur?.status === "active") return { status: "active" as const };
  if (cur?.status === "pending") return { status: "pending" as const };
  // A private crew is invite-only: the invite link (its code) or a member's schedule link.
  if (c!.visibility === "private" && !via.invited && String(via.code ?? "").toUpperCase() !== c!.code) fail("CREW_INVITE_ONLY");
  const status = c!.join_mode === "open" ? "active" : "pending";
  await memberRef(id, actor.id).set({ crew_id: id, user_id: actor.id, role: "member", status, joined_at: nowIso() } satisfies CrewMember);
  if (status === "active") await ref(C.crews, id).update({ members: FieldValue.increment(1) });
  const me = await getProfile(actor.id);
  const managers = (await list<CrewMember>(col(C.crewMembers).where("crew_id", "==", id))).filter((m) => m.status === "active" && m.role !== "member");
  for (const m of managers) {
    await notify(m.user_id, "invite", status === "active" ? `${me?.display_name ?? "นักวิ่ง"} เข้าแก๊ง ${c!.name}` : `${me?.display_name ?? "นักวิ่ง"} ขอเข้าแก๊ง ${c!.name}`, status === "active" ? "สมาชิกใหม่" : "กดเพื่ออนุมัติ", `/app/crews/${id}${status === "pending" ? "?tab=members" : ""}`, { crew_id: id });
  }
  return { status };
}

export async function decideMember(actor: Actor, id: string, userId: string, approve: boolean) {
  if (!canManage(await crewMembership(id, actor.id))) fail("FORBIDDEN");
  const m = await crewMembership(id, userId);
  if (!m || m.status !== "pending") fail("NOT_FOUND");
  const c = await getCrew(id);
  if (approve) {
    await memberRef(id, userId).update({ status: "active", joined_at: nowIso() });
    await ref(C.crews, id).update({ members: FieldValue.increment(1) });
    await notify(userId, "invite", `เข้าแก๊ง ${c?.name ?? ""} แล้ว`, "ดูตารางวิ่งของแก๊งและกดจอยวันที่อยากวิ่ง", `/app/crews/${id}`, { crew_id: id });
  } else {
    await memberRef(id, userId).delete();
  }
}

export async function setMemberRole(actor: Actor, id: string, userId: string, role: Exclude<CrewRole, "owner">) {
  const me = await crewMembership(id, actor.id);
  if (me?.role !== "owner") fail("FORBIDDEN");
  const m = await crewMembership(id, userId);
  if (!m || m.role === "owner") fail("FORBIDDEN");
  await memberRef(id, userId).update({ role });
}

// Leave (yourself) or remove (owner/admin removing a member). The owner can't leave without deleting the crew.
export async function removeMember(actor: Actor, id: string, userId: string) {
  const target = await crewMembership(id, userId);
  if (!target) return;
  if (target.role === "owner") fail("CREW_OWNER_LEAVE");
  if (userId !== actor.id) {
    const me = await crewMembership(id, actor.id);
    if (!canManage(me) || (target.role === "admin" && me!.role !== "owner")) fail("FORBIDDEN");
  }
  await memberRef(id, userId).delete();
  if (target.status === "active") await ref(C.crews, id).update({ members: FieldValue.increment(-1) });
  // Drop their sign-ups for upcoming crew days.
  const upcoming = await crewDays(id, new Date().toISOString(), new Date(Date.now() + 400 * 86400e3).toISOString());
  const batch = db().batch();
  for (const a of upcoming) batch.delete(ref(C.invites, pairId(a.id, userId)));
  await batch.commit();
}

export async function crewMembers(id: string) {
  const ms = await list<CrewMember>(col(C.crewMembers).where("crew_id", "==", id));
  const profiles = await profileMap(ms.map((m) => m.user_id));
  const order: Record<CrewRole, number> = { owner: 0, admin: 1, member: 2 };
  return ms
    .map((m) => ({ ...m, profile: profiles.get(m.user_id) ?? null }))
    .sort((a, b) => (a.status === b.status ? order[a.role] - order[b.role] || a.joined_at.localeCompare(b.joined_at) : a.status === "pending" ? -1 : 1));
}

export async function myCrews(userId: string) {
  const ms = (await list<CrewMember>(col(C.crewMembers).where("user_id", "==", userId)));
  const crews = await Promise.all(ms.map(async (m) => { const c = await getCrew(m.crew_id); return c ? { ...c, my: m } : null; }));
  return crews.filter((c): c is NonNullable<typeof c> => c !== null).sort((a, b) => a.name.localeCompare(b.name, "th"));
}

export async function discoverCrews(limit = 30) {
  return (await list<Crew>(col(C.crews).orderBy("members", "desc").limit(limit * 3))).filter((c) => c.visibility !== "private").slice(0, limit);
}

// Run days a crew has posted (appointments with crew_id), in a time window.
export async function crewDays(crewId: string, fromIso: string, toIso: string) {
  return (await list<Appointment>(col(C.appointments).where("crew_id", "==", crewId)))
    .filter((a) => a.start_at >= fromIso && a.start_at <= toIso)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
}

// Who signed up for each day (accepted invites), plus the day's poster.
export async function daySignups(dayIds: string[]) {
  if (!dayIds.length) return new Map<string, string[]>();
  const inv = await listIn<Invite>(C.invites, "appointment_id", dayIds);
  const out = new Map<string, string[]>();
  for (const i of inv) if (i.status === "accepted") out.set(i.appointment_id, [...(out.get(i.appointment_id) ?? []), i.user_id]);
  return out;
}

// Members sign themselves up for (or drop out of) one crew day.
export async function toggleDay(actor: Actor, appointmentId: string, going: boolean) {
  const a = await getDoc<Appointment>(C.appointments, appointmentId);
  if (!a || !a.crew_id) fail("NOT_FOUND");
  const m = await crewMembership(a!.crew_id!, actor.id);
  if (m?.status !== "active") fail("CREW_MEMBERS_ONLY");
  if (Date.parse(a!.start_at) < Date.now() - 3 * 3600e3) fail("PLAN_OVER");
  const r = ref(C.invites, pairId(appointmentId, actor.id));
  if (going) await r.set({ appointment_id: appointmentId, user_id: actor.id, owner_id: a!.owner_id, status: "accepted", created_at: nowIso() } satisfies Invite);
  else await r.delete();
}

export async function deleteCrew(actor: Actor, id: string) {
  const c = await getCrew(id);
  if (!c || c.owner_id !== actor.id) fail("FORBIDDEN");
  const ms = await list<CrewMember>(col(C.crewMembers).where("crew_id", "==", id));
  const days = await list<WithId<Appointment>>(col(C.appointments).where("crew_id", "==", id));
  const batch = db().batch();
  ms.forEach((m) => batch.delete(ref(C.crewMembers, m.id)));
  days.filter((d) => d.start_at > new Date().toISOString()).forEach((d) => batch.delete(ref(C.appointments, d.id)));
  batch.delete(ref(C.crews, id));
  await batch.commit();
}

// ---------- results of a crew day ----------
// Each signed-up member's run for that day: a run started from the day itself, or otherwise
// their longest finished run that started from 2 h before to 8 h after the posted time.
export async function dayResults(appointmentId: string) {
  const a = await getDoc<Appointment>(C.appointments, appointmentId);
  if (!a) return null;
  const going = (await daySignups([appointmentId])).get(appointmentId) ?? [];
  const people = [...new Set([a.owner_id, ...going])];
  const t = Date.parse(a.start_at);
  const from = new Date(t - 2 * 3600e3).toISOString(), to = new Date(t + 8 * 3600e3).toISOString();
  // Uses the existing (user_id, status, started_at) index.
  const sessions = (await Promise.all(people.map((u) =>
    list<RunSession>(col(C.sessions).where("user_id", "==", u).where("status", "==", "finished").where("started_at", ">=", from).where("started_at", "<=", to).orderBy("started_at", "desc").limit(10)),
  ))).flat();
  const profiles = await profileMap(people);
  const rows = people.map((u) => {
    const mine = sessions.filter((s) => s.user_id === u).sort((x, y) => {
      const xa = x.appointment_id === appointmentId ? 1 : 0, ya = y.appointment_id === appointmentId ? 1 : 0;
      return ya - xa || y.distance_m - x.distance_m;
    });
    const s = mine[0] ?? null;
    return {
      user_id: u, profile: profiles.get(u) ?? null, signedUp: going.includes(u) || u === a.owner_id, host: u === a.owner_id,
      session: s ? { id: s.id, distance_m: s.distance_m, seconds: s.moving_seconds, started_at: s.started_at, path: s.path ?? null, sport: s.sport ?? "run" } : null,
    };
  });
  rows.sort((x, y) => (y.session?.distance_m ?? -1) - (x.session?.distance_m ?? -1));
  return { day: a, rows };
}
