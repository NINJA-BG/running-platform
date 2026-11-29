import "server-only";
import { createHmac } from "node:crypto";
import { C, getDoc, nowIso, ref, fail, importRun, myRegistrations, type Actor } from "@/lib/db";
import { stravaConfigured } from "@/lib/config";

// Strava: runners connect once, then runs recorded on any watch that syncs to Strava
// (Garmin, Apple Watch, Coros, Polar, Suunto, Huawei, Amazfit…) come into Wing automatically.
// Tokens stay on the server (Firestore denies all client access).

const API = "https://www.strava.com/api/v3";
// Trim: values pasted into Vercel often carry a stray space or newline.
const CID = (): string => (process.env.STRAVA_CLIENT_ID ?? "").trim();
const SECRET = (): string => (process.env.STRAVA_CLIENT_SECRET ?? "").trim();
const OAUTH = "https://www.strava.com/oauth";

export type StravaLink = {
  user_id: string; athlete_id: number; athlete_name: string | null;
  access_token: string; refresh_token: string; expires_at: number;
  scope: string; connected_at: string; last_sync_at: string | null; last_activity_at: number | null;
};

const SPORT: Record<string, string> = { Run: "run", TrailRun: "trail_run", Walk: "walk", Hike: "hike" };

export function verifyToken() {
  return createHmac("sha256", SECRET()).update("wing-strava-webhook").digest("hex").slice(0, 32);
}

export function authorizeUrl(redirectUri: string, state: string) {
  const u = new URL(`${OAUTH}/authorize`);
  u.searchParams.set("client_id", CID());
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("approval_prompt", "auto");
  u.searchParams.set("scope", "read,activity:read_all");
  u.searchParams.set("state", state);
  return u.toString();
}

type TokenResponse = { access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number; firstname?: string; lastname?: string } };

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${OAUTH}/token`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: CID(), client_secret: SECRET(), ...body }),
  });
  if (!res.ok) fail("STRAVA_AUTH_FAILED");
  return res.json();
}

export async function connect(uid: string, code: string, scope: string) {
  if (!stravaConfigured()) fail("STRAVA_NOT_CONFIGURED");
  if (!scope.includes("activity:read")) fail("STRAVA_SCOPE");
  const t = await tokenRequest({ code, grant_type: "authorization_code" });
  if (!t.athlete?.id) fail("STRAVA_AUTH_FAILED");
  // One Strava account links to one Wing account.
  const owner = await getDoc<{ user_id: string }>(C.stravaAthletes, String(t.athlete!.id));
  if (owner && owner.user_id !== uid) fail("STRAVA_LINKED_ELSEWHERE");
  const link: StravaLink = {
    user_id: uid, athlete_id: t.athlete!.id, athlete_name: [t.athlete!.firstname, t.athlete!.lastname].filter(Boolean).join(" ") || null,
    access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at, scope,
    connected_at: nowIso(), last_sync_at: null, last_activity_at: null,
  };
  await ref(C.stravaLinks, uid).set(link);
  await ref(C.stravaAthletes, String(link.athlete_id)).set({ user_id: uid });
  return link;
}

export const getLink = (uid: string) => getDoc<StravaLink>(C.stravaLinks, uid);

async function accessToken(link: StravaLink) {
  if (link.expires_at - 120 > Date.now() / 1000) return link.access_token;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: link.refresh_token });
  await ref(C.stravaLinks, link.user_id).update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at });
  return t.access_token;
}

async function api<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 401) fail("STRAVA_AUTH_FAILED");
  if (res.status === 429) fail("STRAVA_RATE_LIMIT");
  if (!res.ok) fail("STRAVA_ERROR");
  return res.json();
}

type Activity = { id: number; name: string; sport_type?: string; type?: string; start_date: string; manual?: boolean; trainer?: boolean; map?: { summary_polyline?: string } };
type Streams = { latlng?: { data: [number, number][] }; time?: { data: number[] }; altitude?: { data: number[] }; heartrate?: { data: number[] } };

// Import one Strava activity. Returns "imported" | "skipped" | "exists".
async function importActivity(actor: Actor, token: string, a: Activity): Promise<"imported" | "skipped" | "exists"> {
  const sport = SPORT[a.sport_type ?? a.type ?? ""];
  if (!sport || a.manual || a.trainer || !a.map?.summary_polyline) return "skipped";
  const s = await api<Streams>(token, `/activities/${a.id}/streams?keys=latlng,time,altitude,heartrate&key_by_type=true`);
  const ll = s.latlng?.data ?? [], tm = s.time?.data ?? [];
  if (ll.length < 2 || tm.length !== ll.length) return "skipped";
  const t0 = Date.parse(a.start_date);
  const points = ll.map(([lat, lng], i) => ({ t: t0 + tm[i] * 1000, lat, lng, alt: s.altitude?.data?.[i] ?? null, hr: s.heartrate?.data?.[i] ?? null }));
  // Count toward an event automatically when exactly one registered event covers this run (organizer still reviews it).
  const regs = (await myRegistrations(actor.id)).filter((r) => {
    if (r.status !== "registered" || !r.distance) return false;
    const early = r.event.event_type === "onsite" ? 2 * 3600e3 : 0;
    return t0 >= Date.parse(r.event.start_at) - early && t0 <= Date.parse(r.event.end_at) && ["published", "registration_closed", "ongoing", "completed"].includes(r.event.status);
  });
  try {
    await importRun(actor, { points, sport, registrationId: regs.length === 1 ? regs[0].id : null, source: "strava", dedupeKey: `strava:${a.id}`, name: a.name });
    return "imported";
  } catch (e) {
    const code = (e as Error).message;
    if (code === "ALREADY_IMPORTED") return "exists";
    if (["BAD_FILE", "IMPORT_TOO_OLD", "IMPORT_TOO_LONG", "IMPORT_OUTSIDE_EVENT"].includes(code)) {
      if (code === "IMPORT_OUTSIDE_EVENT" && regs.length === 1) {
        await importRun(actor, { points, sport, source: "strava", dedupeKey: `strava:${a.id}`, name: a.name }).catch(() => {});
        return "imported";
      }
      return "skipped";
    }
    throw e;
  }
}

// Pull recent activities (since the last one we saw, or the last 14 days the first time).
export async function syncUser(actor: Actor, opts: { days?: number } = {}) {
  const link = await getLink(actor.id);
  if (!link) fail("STRAVA_NOT_CONNECTED");
  const token = await accessToken(link!);
  const after = link!.last_activity_at ? link!.last_activity_at - 3600 : Math.floor(Date.now() / 1000) - (opts.days ?? 14) * 86400;
  const acts = await api<Activity[]>(token, `/athlete/activities?after=${after}&per_page=30`);
  let imported = 0, skipped = 0, latest = link!.last_activity_at ?? 0;
  for (const a of acts.sort((x, y) => Date.parse(x.start_date) - Date.parse(y.start_date))) {
    const r = await importActivity(actor, token, a);
    if (r === "imported") imported++; else if (r === "skipped") skipped++;
    latest = Math.max(latest, Math.floor(Date.parse(a.start_date) / 1000));
  }
  await ref(C.stravaLinks, actor.id).update({ last_sync_at: nowIso(), last_activity_at: latest || null });
  return { imported, skipped, checked: acts.length };
}

export async function syncOne(athleteId: number, activityId: number) {
  const owner = await getDoc<{ user_id: string }>(C.stravaAthletes, String(athleteId));
  if (!owner) return "unknown";
  const link = await getLink(owner.user_id);
  if (!link) return "unknown";
  const actor: Actor = { id: owner.user_id, role: "runner" };
  const token = await accessToken(link);
  const a = await api<Activity>(token, `/activities/${activityId}`);
  const r = await importActivity(actor, token, a);
  await ref(C.stravaLinks, owner.user_id).update({ last_sync_at: nowIso(), last_activity_at: Math.max(link.last_activity_at ?? 0, Math.floor(Date.parse(a.start_date) / 1000)) });
  return r;
}

export async function disconnect(uid: string, revoke = true) {
  const link = await getLink(uid);
  if (!link) return;
  if (revoke) {
    try {
      const token = await accessToken(link);
      await fetch(`${OAUTH}/deauthorize`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
    } catch { /* already revoked on Strava's side */ }
  }
  await ref(C.stravaLinks, uid).delete();
  await ref(C.stravaAthletes, String(link.athlete_id)).delete();
}

export async function disconnectAthlete(athleteId: number) {
  const owner = await getDoc<{ user_id: string }>(C.stravaAthletes, String(athleteId));
  if (owner) await disconnect(owner.user_id, false);
}

// Webhook subscription (one per Strava app). Admin-only button calls this.
export async function subscriptionStatus() {
  if (!stravaConfigured()) return null;
  const u = `${API}/push_subscriptions?client_id=${encodeURIComponent(CID())}&client_secret=${encodeURIComponent(SECRET())}`;
  const res = await fetch(u, { cache: "no-store" });
  if (!res.ok) return null;
  const rows = (await res.json()) as { id: number; callback_url: string }[];
  return rows[0] ?? null;
}

export async function subscribe(callbackUrl: string) {
  const form = new URLSearchParams({
    client_id: CID(), client_secret: SECRET(),
    callback_url: callbackUrl, verify_token: verifyToken(),
  });
  const res = await fetch(`${API}/push_subscriptions`, { method: "POST", body: form });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("strava subscribe failed", res.status, detail.slice(0, 500));
    // Already subscribed counts as success.
    if (/already exists/i.test(detail)) return { ok: true };
    throw Object.assign(new Error("STRAVA_SUBSCRIBE_FAILED"), { detail: `${res.status} ${detail.slice(0, 200)}` });
  }
  return res.json();
}
