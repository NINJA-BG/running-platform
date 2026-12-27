import "server-only";
import { randomUUID } from "node:crypto";
import type { DocumentReference, DocumentSnapshot, Query, Transaction } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";

// Collection names. Field names inside documents keep the snake_case used across the UI.
export const C = {
  users: "users",
  profiles: "profiles",
  usernames: "usernames",
  prefs: "prefs",
  consents: "consents",
  organizers: "organizers",
  orgSlugs: "org_slugs",
  orgMembers: "org_members",
  categories: "categories",
  events: "events",
  eventCodes: "event_codes",
  routes: "routes",
  registrations: "registrations",
  groups: "groups",
  groupCodes: "group_codes",
  groupMembers: "group_members",
  sessions: "sessions",
  chunks: "chunks",
  results: "results",
  photos: "photos",
  userAchievements: "user_achievements",
  follows: "follows",
  appointments: "appointments",
  invites: "invites",
  notifications: "notifications",
  pushTokens: "push_tokens",
  audit: "audit_logs",
  meta: "meta",
  crews: "crews",
  races: "races",
  crewMembers: "crew_members",
  groupPhotos: "group_photos",
  stravaLinks: "strava_links",
  stravaAthletes: "strava_athletes",
} as const;

export class AppError extends Error {
  constructor(public code: string) {
    super(code);
  }
}
export const fail = (code: string): never => {
  throw new AppError(code);
};

export const col = (name: string) => db().collection(name);
export const ref = (name: string, id: string) => db().collection(name).doc(id);
export const newId = () => randomUUID();
export const nowIso = () => new Date().toISOString();
export const pairId = (a: string, b: string) => `${a}_${b}`;

export type WithId<T> = T & { id: string };

export function withId<T>(snap: DocumentSnapshot): WithId<T> | null {
  if (!snap.exists) return null;
  return { ...(snap.data() as T), id: snap.id };
}

export async function getDoc<T>(name: string, id: string | null | undefined): Promise<WithId<T> | null> {
  if (!id) return null;
  return withId<T>(await ref(name, id).get());
}

export async function list<T>(q: Query): Promise<WithId<T>[]> {
  const s = await q.get();
  return s.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
}

export async function count(q: Query): Promise<number> {
  const s = await q.count().get();
  return s.data().count;
}

// Fetch many documents by id (keeps order, drops missing).
export async function getMany<T>(name: string, ids: (string | null | undefined)[]): Promise<WithId<T>[]> {
  const unique = [...new Set(ids.filter(Boolean) as string[])];
  if (!unique.length) return [];
  const out: WithId<T>[] = [];
  for (const part of chunk(unique, 300)) {
    const snaps = await db().getAll(...part.map((id) => ref(name, id)));
    for (const s of snaps) {
      const v = withId<T>(s);
      if (v) out.push(v);
    }
  }
  return out;
}

export async function mapById<T>(name: string, ids: (string | null | undefined)[]) {
  const rows = await getMany<T>(name, ids);
  return new Map(rows.map((r) => [r.id, r]));
}

// Firestore "in" filters accept at most 30 values.
export async function listIn<T>(name: string, field: string, values: string[], extra?: (q: Query) => Query): Promise<WithId<T>[]> {
  const unique = [...new Set(values)];
  const out: WithId<T>[] = [];
  for (const part of chunk(unique, 30)) {
    let q: Query = col(name).where(field, "in", part);
    if (extra) q = extra(q);
    out.push(...(await list<T>(q)));
  }
  return out;
}

export function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

export async function txGet<T>(tx: Transaction, r: DocumentReference): Promise<WithId<T> | null> {
  return withId<T>(await tx.get(r));
}

export async function audit(actor: string | null, action: string, entity: string, entityId: string, detail: Record<string, unknown> = {}) {
  await col(C.audit).add({ actor_id: actor, action, entity, entity_id: entityId, detail, created_at: nowIso() });
}
