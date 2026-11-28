import "server-only";
import { db } from "@/lib/firebase/admin";
import { C, col, ref, getDoc, getMany, list, count, listIn, newId, nowIso, fail, audit, pairId, txGet, type WithId } from "./core";
import { notify, findUserByEmail, addConsents, profileMap, type Actor } from "./users";
import { ALLOWED_MOVES, timedStatus } from "@/lib/run-engine";
import {
  ACTIVE_STATUSES, DEFAULT_CATEGORIES, VISIBLE_STATUSES,
  type Category, type Checkpoint, type Distance, type EventDoc, type EventStatus, type LatLng, type OrgMember,
  type Organizer, type OrgStatus, type RaceResult, type Registration, type RouteDoc, type RunSession,
} from "./types";

export type EventRow = WithId<EventDoc>;
const isAdmin = (a: Actor | null) => a?.role === "admin";

// ---------- organizers ----------
export async function applyOrganizer(actor: Actor, input: { name: string; slug: string; description: string; contact_email: string }) {
  const id = newId();
  const slug = input.slug.trim().toLowerCase();
  await db().runTransaction(async (tx) => {
    const slugRef = ref(C.orgSlugs, slug);
    if ((await tx.get(slugRef)).exists) fail("SLUG_TAKEN");
    const now = nowIso();
    tx.set(slugRef, { organizer_id: id });
    tx.set(ref(C.organizers, id), {
      name: input.name.trim(), slug, description: input.description || null, contact_email: input.contact_email || null,
      status: "pending", reject_reason: null, created_by: actor.id, created_at: now,
    } satisfies Organizer);
    tx.set(ref(C.orgMembers, pairId(id, actor.id)), { organizer_id: id, user_id: actor.id, member_role: "owner", created_at: now } satisfies OrgMember);
  });
  await audit(actor.id, "organizer.apply", "organizers", id, { name: input.name });
  return id;
}

export const getOrganizer = (id: string) => getDoc<Organizer>(C.organizers, id);

export async function membershipsOf(uid: string) {
  const ms = await list<OrgMember>(col(C.orgMembers).where("user_id", "==", uid));
  const orgs = await Promise.all(ms.map((m) => getOrganizer(m.organizer_id)));
  return ms.flatMap((m, i) => (orgs[i] ? [{ id: orgs[i]!.id, name: orgs[i]!.name, status: orgs[i]!.status, member_role: m.member_role }] : []));
}

export async function orgMembers(orgId: string) {
  const ms = await list<OrgMember>(col(C.orgMembers).where("organizer_id", "==", orgId));
  const profiles = await profileMap(ms.map((m) => m.user_id));
  return ms.map((m) => ({ ...m, profile: profiles.get(m.user_id) ?? null }));
}

export async function isOrgMember(uid: string | null | undefined, orgId: string) {
  if (!uid) return false;
  return (await ref(C.orgMembers, pairId(orgId, uid)).get()).exists;
}
async function isOrgOwner(uid: string, orgId: string) {
  const m = await getDoc<OrgMember>(C.orgMembers, pairId(orgId, uid));
  return m?.member_role === "owner";
}

export async function listOrganizers(status?: OrgStatus) {
  const q = status ? col(C.organizers).where("status", "==", status) : col(C.organizers);
  const rows = await list<Organizer>(q);
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function reviewOrganizer(actor: Actor, orgId: string, status: OrgStatus, reason: string | null) {
  if (!isAdmin(actor)) fail("FORBIDDEN");
  if (!["pending", "approved", "suspended"].includes(status)) fail("INVALID_TRANSITION");
  const org = await getOrganizer(orgId);
  if (!org) fail("NOT_FOUND");
  await ref(C.organizers, orgId).update({ status, reject_reason: status === "approved" ? null : reason || null });
  await audit(actor.id, `organizer.${status}`, "organizers", orgId, { reason });
  const title = status === "approved" ? "บัญชีผู้จัดงานได้รับการอนุมัติ" : status === "suspended" ? "บัญชีผู้จัดงานถูกระงับ" : "สถานะบัญชีผู้จัดงานเปลี่ยน";
  const members = await list<OrgMember>(col(C.orgMembers).where("organizer_id", "==", orgId));
  await Promise.all(members.map((m) => notify(m.user_id, "system", title, org!.name + (reason ? ` · ${reason}` : ""), `/org/${orgId}`)));
}

export async function addOrgMember(actor: Actor, orgId: string, email: string) {
  if (!(isAdmin(actor) || (await isOrgOwner(actor.id, orgId)))) fail("FORBIDDEN");
  const u = await findUserByEmail(email);
  if (!u) fail("USER_NOT_FOUND");
  const r = ref(C.orgMembers, pairId(orgId, u!.id));
  if (!(await r.get()).exists) await r.set({ organizer_id: orgId, user_id: u!.id, member_role: "staff", created_at: nowIso() } satisfies OrgMember);
  await audit(actor.id, "organizer.add_member", "organizers", orgId, { user: u!.id });
}

export async function removeOrgMember(actor: Actor, orgId: string, uid: string) {
  if (!(isAdmin(actor) || (await isOrgOwner(actor.id, orgId)))) fail("FORBIDDEN");
  const m = await getDoc<OrgMember>(C.orgMembers, pairId(orgId, uid));
  if (!m || m.member_role === "owner") return;
  await ref(C.orgMembers, pairId(orgId, uid)).delete();
  await audit(actor.id, "organizer.remove_member", "organizers", orgId, { user: uid });
}

// ---------- categories ----------
export async function listCategories(): Promise<WithId<Category>[]> {
  const rows = await list<Category>(col(C.categories));
  if (!rows.length) {
    // First run: seed the defaults so organizers have something to choose.
    const batch = db().batch();
    for (const c of DEFAULT_CATEGORIES) batch.set(ref(C.categories, c.slug), c);
    await batch.commit();
    return DEFAULT_CATEGORIES.map((c) => ({ ...c, id: c.slug }));
  }
  return rows.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
}
export async function saveCategory(actor: Actor, c: Category) {
  if (!isAdmin(actor)) fail("FORBIDDEN");
  const r = ref(C.categories, c.slug);
  if ((await r.get()).exists) fail("SLUG_TAKEN");
  await r.set(c);
}
export async function deleteCategory(actor: Actor, id: string) {
  if (!isAdmin(actor)) fail("FORBIDDEN");
  await ref(C.categories, id).delete();
}

// ---------- events ----------
export async function getEvent(id: string | null | undefined): Promise<EventRow | null> {
  return getDoc<EventDoc>(C.events, id ?? null);
}

export async function isEventStaff(actor: Actor | null, e: Pick<EventDoc, "organizer_id">) {
  if (!actor) return false;
  return isAdmin(actor) || isOrgMember(actor.id, e.organizer_id);
}

// Events runners can see. Staff and admins see their own drafts too.
export async function canSeeEvent(actor: Actor | null, e: EventDoc) {
  return VISIBLE_STATUSES.includes(e.status) || (await isEventStaff(actor, e));
}

export type EventInput = Pick<EventDoc, "name" | "code" | "description" | "rules" | "category_id" | "event_type" | "competition_type" | "start_at" | "end_at" | "reg_start_at" | "reg_end_at" | "location_name" | "location" | "max_participants">;

export async function createEvent(actor: Actor, orgId: string, input: EventInput, distancesKm: number[]) {
  if (!(isAdmin(actor) || (await isOrgMember(actor.id, orgId)))) fail("FORBIDDEN");
  const id = newId();
  await db().runTransaction(async (tx) => {
    const codeRef = ref(C.eventCodes, input.code);
    if ((await tx.get(codeRef)).exists) fail("CODE_TAKEN");
    const now = nowIso();
    const distances: Distance[] = distancesKm.map((k, i) => ({ id: newId(), label: `${k} กม.`, distance_m: Math.round(k * 1000), max_participants: null, cutoff_seconds: null, sort: i }));
    tx.set(codeRef, { event_id: id });
    tx.set(ref(C.events, id), {
      ...input, organizer_id: orgId, banner_url: null, status: "draft", reject_reason: null, created_by: actor.id,
      created_at: now, updated_at: now, distances, reg_count: 0, dist_counts: {}, reg_seq: 0,
    } satisfies EventDoc);
  });
  return id;
}

export async function updateEvent(actor: Actor, id: string, input: EventInput) {
  const e = await getEvent(id);
  if (!e) fail("NOT_FOUND");
  if (!(await isEventStaff(actor, e!))) fail("FORBIDDEN");
  await db().runTransaction(async (tx) => {
    if (input.code !== e!.code) {
      const codeRef = ref(C.eventCodes, input.code);
      if ((await tx.get(codeRef)).exists) fail("CODE_TAKEN");
      tx.delete(ref(C.eventCodes, e!.code));
      tx.set(codeRef, { event_id: id });
    }
    tx.update(ref(C.events, id), { ...input, updated_at: nowIso() });
  });
}

export async function setBanner(actor: Actor, id: string, url: string | null) {
  const e = await getEvent(id);
  if (!e || !(await isEventStaff(actor, e))) fail("FORBIDDEN");
  await ref(C.events, id).update({ banner_url: url, updated_at: nowIso() });
}

export async function addDistance(actor: Actor, eventId: string, d: Omit<Distance, "id">) {
  const eRef = ref(C.events, eventId);
  const e = await getEvent(eventId);
  if (!e || !(await isEventStaff(actor, e))) fail("FORBIDDEN");
  await db().runTransaction(async (tx) => {
    const cur = await txGet<EventDoc>(tx, eRef);
    if (!cur) fail("NOT_FOUND");
    tx.update(eRef, { distances: [...cur!.distances, { ...d, id: newId() }].sort((a, b) => a.sort - b.sort || a.distance_m - b.distance_m), updated_at: nowIso() });
  });
}

export async function removeDistance(actor: Actor, eventId: string, distanceId: string) {
  const eRef = ref(C.events, eventId);
  const e = await getEvent(eventId);
  if (!e || !(await isEventStaff(actor, e))) fail("FORBIDDEN");
  // Keep runners' registrations safe: a distance with any registration cannot be removed.
  const used = await count(col(C.registrations).where("distance_id", "==", distanceId).limit(1));
  if (used > 0) fail("DISTANCE_IN_USE");
  await db().runTransaction(async (tx) => {
    const cur = await txGet<EventDoc>(tx, eRef);
    if (!cur) fail("NOT_FOUND");
    tx.update(eRef, { distances: cur!.distances.filter((x) => x.id !== distanceId), updated_at: nowIso() });
    tx.delete(ref(C.routes, distanceId));
  });
}

export async function setEventStatus(actor: Actor, eventId: string, to: EventStatus, reason: string | null) {
  const e = await getEvent(eventId);
  if (!e) fail("NOT_FOUND");
  const admin = isAdmin(actor);
  if (!(admin || (await isOrgMember(actor.id, e!.organizer_id)))) fail("FORBIDDEN");
  if (e!.status === to) return;
  const move = `${e!.status}>${to}`;
  if (!admin && !ALLOWED_MOVES.includes(move)) fail("INVALID_TRANSITION");
  if (to === "pending_approval" || to === "published") {
    const org = await getOrganizer(e!.organizer_id);
    if (org?.status !== "approved") fail("ORGANIZER_NOT_APPROVED");
    if (!e!.distances.length) fail("NO_DISTANCES");
    if (e!.event_type === "onsite") {
      const routes = await Promise.all(e!.distances.map((d) => ref(C.routes, d.id).get()));
      if (routes.some((r) => !r.exists)) fail("ROUTE_MISSING");
    }
  }
  if (admin && move === "pending_approval>draft" && !(reason ?? "").trim()) fail("REASON_REQUIRED");
  await ref(C.events, eventId).update({ status: to, reject_reason: move === "pending_approval>draft" ? reason : null, updated_at: nowIso() });
  await audit(actor.id, "event.status", "events", eventId, { from: e!.status, to, reason });

  if (admin && (move === "pending_approval>published" || move === "pending_approval>draft")) {
    const members = await list<OrgMember>(col(C.orgMembers).where("organizer_id", "==", e!.organizer_id));
    await Promise.all(members.map((m) => notify(m.user_id, "system",
      to === "published" ? `อนุมัติกิจกรรมแล้ว: ${e!.name}` : `กิจกรรมถูกส่งกลับให้แก้ไข: ${e!.name}`,
      to === "published" ? "นักวิ่งเห็นกิจกรรมนี้แล้ว" : reason, `/org/${e!.organizer_id}/events/${eventId}`)));
  }
  if (to === "published" && e!.status === "pending_approval") {
    // Tell runners who joined this organizer's earlier events.
    const past = await list<EventDoc>(col(C.events).where("organizer_id", "==", e!.organizer_id));
    const ids = past.map((p) => p.id).filter((x) => x !== eventId);
    const regs = ids.length ? await listIn<Registration>(C.registrations, "event_id", ids) : [];
    const users = [...new Set(regs.map((r) => r.user_id))];
    const close = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(e!.reg_end_at));
    await Promise.all(users.map((u) => notify(u, "event_open", `เปิดรับสมัครแล้ว: ${e!.name}`, `สมัครฟรี · ปิดรับ ${close}`, `/events/${eventId}`)));
  }
}

// Time-based status changes; run from the cron route, and lazily when events are read.
export async function refreshEventStatuses(now = Date.now()) {
  const rows = await list<EventDoc>(col(C.events).where("status", "in", ACTIVE_STATUSES));
  let n = 0;
  for (const e of rows) {
    const next = timedStatus(e, now);
    if (next !== e.status) {
      await ref(C.events, e.id).update({ status: next, updated_at: nowIso() });
      n++;
    }
  }
  return n;
}

function withTimedStatus(e: EventRow): EventRow {
  return { ...e, status: timedStatus(e, Date.now()) as EventStatus };
}

export async function listPublicEvents(opts: { category?: string; type?: string; q?: string } = {}) {
  const rows = (await list<EventDoc>(col(C.events).where("status", "in", ACTIVE_STATUSES))).map(withTimedStatus)
    .filter((e) => ACTIVE_STATUSES.includes(e.status));
  return rows
    .filter((e) => !opts.category || e.category_id === opts.category)
    .filter((e) => !opts.type || e.event_type === opts.type)
    .filter((e) => !opts.q || e.name.toLowerCase().includes(opts.q.toLowerCase()))
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
}

export async function listOrgEvents(orgId: string) {
  const rows = await list<EventDoc>(col(C.events).where("organizer_id", "==", orgId));
  return rows.map(withTimedStatus).sort((a, b) => b.start_at.localeCompare(a.start_at));
}

export async function listEventsByStatus(status?: EventStatus) {
  const rows = await list<EventDoc>(status ? col(C.events).where("status", "==", status) : col(C.events));
  return rows.map(withTimedStatus).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getEventForViewer(actor: Actor | null, id: string) {
  const e = await getEvent(id);
  if (!e) return null;
  const view = withTimedStatus(e);
  if (!(await canSeeEvent(actor, view))) return null;
  return view;
}

// ---------- routes ----------
export async function saveRoute(actor: Actor, eventId: string, distanceId: string, path: LatLng[], checkpoints: Omit<Checkpoint, "seq">[]) {
  const e = await getEvent(eventId);
  if (!e || !e.distances.some((d) => d.id === distanceId)) fail("NOT_FOUND");
  if (!(await isEventStaff(actor, e!))) fail("FORBIDDEN");
  const clean = path.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180);
  if (clean.length < 2) fail("ROUTE_TOO_SHORT");
  const cps: Checkpoint[] = checkpoints
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng))
    .map((c, i) => ({ seq: i + 1, name: (c.name || "").trim() || `CP${i + 1}`, lat: c.lat, lng: c.lng, radius_m: Math.min(500, Math.max(10, Math.round(c.radius_m || 50))) }));
  await ref(C.routes, distanceId).set({ event_id: eventId, distance_id: distanceId, path: clean, checkpoints: cps, updated_at: nowIso() } satisfies RouteDoc);
  await audit(actor.id, "event.route", "events", eventId, { distance: distanceId, checkpoints: cps.length });
}

export async function getEventRoutes(e: EventRow) {
  const snaps = await Promise.all(e.distances.map((d) => getDoc<RouteDoc>(C.routes, d.id)));
  return snaps.filter(Boolean) as WithId<RouteDoc>[];
}
export const getRoute = (distanceId: string) => getDoc<RouteDoc>(C.routes, distanceId);

// ---------- registration ----------
export type RegistrationRow = WithId<Registration>;

export async function registerForEvent(actor: Actor & { suspended?: boolean }, eventId: string, distanceId: string, bib: string, accept: boolean) {
  if (!accept) fail("CONSENT_REQUIRED");
  if (actor.suspended) fail("ACCOUNT_SUSPENDED");
  const eRef = ref(C.events, eventId);
  const rRef = ref(C.registrations, pairId(eventId, actor.id));
  const regNo = await db().runTransaction(async (tx) => {
    const e = await txGet<EventDoc>(tx, eRef);
    if (!e) fail("NOT_FOUND");
    const existing = await txGet<Registration>(tx, rRef);
    const now = Date.now();
    const status = timedStatus(e!, now);
    if (!["published", "ongoing"].includes(status) || now < Date.parse(e!.reg_start_at) || now > Date.parse(e!.reg_end_at)) fail("REGISTRATION_CLOSED");
    const d = e!.distances.find((x) => x.id === distanceId);
    if (!d) fail("DISTANCE_NOT_FOUND");
    if (existing?.status === "registered") fail("ALREADY_REGISTERED");
    if (e!.max_participants && e!.reg_count >= e!.max_participants) fail("EVENT_FULL");
    if (d!.max_participants && (e!.dist_counts[distanceId] ?? 0) >= d!.max_participants) fail("DISTANCE_FULL");
    const seq = (e!.reg_seq ?? 0) + 1;
    const no = `${e!.code}-${String(seq).padStart(5, "0")}`;
    tx.set(rRef, {
      event_id: eventId, distance_id: distanceId, user_id: actor.id, reg_no: no, bib_name: bib.trim().slice(0, 40) || null,
      status: "registered", created_at: nowIso(), cancelled_at: null,
    } satisfies Registration);
    tx.update(eRef, { reg_seq: seq, reg_count: e!.reg_count + 1, dist_counts: { ...e!.dist_counts, [distanceId]: (e!.dist_counts[distanceId] ?? 0) + 1 } });
    return no;
  });
  await addConsents(actor.id, ["terms", "location"]);
  return { id: rRef.id, reg_no: regNo };
}

export async function cancelRegistration(actor: Actor, registrationId: string) {
  const rRef = ref(C.registrations, registrationId);
  const finished = await count(col(C.sessions).where("registration_id", "==", registrationId).where("status", "==", "finished").limit(1));
  await db().runTransaction(async (tx) => {
    const r = await txGet<Registration>(tx, rRef);
    if (!r || r.user_id !== actor.id) fail("NOT_FOUND");
    const eRef = ref(C.events, r!.event_id);
    const e = await txGet<EventDoc>(tx, eRef);
    if (r!.status !== "registered") fail("ALREADY_CANCELLED");
    if (!e || Date.now() > Date.parse(e.reg_end_at)) fail("CANCEL_CLOSED");
    if (finished > 0) fail("ALREADY_RAN");
    tx.update(rRef, { status: "cancelled", cancelled_at: nowIso() });
    tx.update(eRef, { reg_count: Math.max(0, e!.reg_count - 1), dist_counts: { ...e!.dist_counts, [r!.distance_id]: Math.max(0, (e!.dist_counts[r!.distance_id] ?? 1) - 1) } });
    tx.delete(ref(C.results, registrationId));
  });
}

export const getRegistration = (id: string) => getDoc<Registration>(C.registrations, id);

export async function myRegistrations(uid: string) {
  const regs = await list<Registration>(col(C.registrations).where("user_id", "==", uid));
  const events = new Map((await Promise.all([...new Set(regs.map((r) => r.event_id))].map(getEvent))).filter(Boolean).map((e) => [e!.id, withTimedStatus(e!)]));
  const results = await listResultsByIds(regs.map((r) => r.id));
  return regs
    .filter((r) => events.has(r.event_id))
    .map((r) => {
      const event = events.get(r.event_id)!;
      return { ...r, event, distance: event.distances.find((d) => d.id === r.distance_id) ?? null, result: results.get(r.id) ?? null };
    })
    .sort((a, b) => b.event.start_at.localeCompare(a.event.start_at));
}

async function listResultsByIds(ids: string[]) {
  const rows = await getMany<RaceResult>(C.results, ids);
  return new Map(rows.map((r) => [r.id, r]));
}

export async function eventRegistrations(eventId: string) {
  const regs = await list<Registration>(col(C.registrations).where("event_id", "==", eventId));
  const profiles = await profileMap(regs.map((r) => r.user_id));
  const results = await listResultsByIds(regs.map((r) => r.id));
  const sessions = await list<RunSession>(col(C.sessions).where("event_id", "==", eventId));
  return regs
    .map((r) => ({
      ...r, profile: profiles.get(r.user_id) ?? null, result: results.get(r.id) ?? null,
      sessions: sessions.filter((s) => s.registration_id === r.id),
    }))
    .sort((a, b) => a.reg_no.localeCompare(b.reg_no));
}

export async function eventLiveStatus(eventId: string) {
  const regs = (await eventRegistrations(eventId)).filter((r) => r.status === "registered");
  let notStarted = 0, running = 0, finished = 0, inProgress = 0;
  for (const r of regs) {
    const isRunning = r.sessions.some((s) => s.status === "active" || s.status === "paused");
    const done = Boolean(r.result?.completed);
    if (!r.sessions.length) notStarted++;
    if (isRunning) running++;
    if (done) finished++;
    if (r.sessions.length && !done && !isRunning) inProgress++;
  }
  return { registered: regs.length, not_started: notStarted, running, finished, in_progress: inProgress };
}
