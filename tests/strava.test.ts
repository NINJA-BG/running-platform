import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "wing.test" }) }));

import { FakeDb } from "./fake-firestore";
import { setTestDb } from "@/lib/firebase/admin";
import * as dbm from "@/lib/db";
import type { Actor } from "@/lib/db";

const fake = new FakeDb();
setTestDb(fake);
process.env.STRAVA_CLIENT_ID = "123";
process.env.STRAVA_CLIENT_SECRET = "s3cret";

const strava = await import("@/lib/strava");
const me: Actor = { id: "u-strava", role: "runner" };
const other: Actor = { id: "u-other", role: "runner" };

// A 2 km run north, one point every 5 s at ~5:00/km, with HR and altitude.
const t0 = Date.now() - 2 * 3600e3;
const n = 121;
const latlng = Array.from({ length: n }, (_, i) => [13.7 + (i * 16.67) / 111195, 100.5]);
const time = Array.from({ length: n }, (_, i) => i * 5);
const activities = [
  { id: 1, name: "Morning Run", sport_type: "Run", start_date: new Date(t0).toISOString(), map: { summary_polyline: "abc" } },
  { id: 2, name: "Bike", sport_type: "Ride", start_date: new Date(t0 + 1000).toISOString(), map: { summary_polyline: "abc" } },
  { id: 3, name: "Treadmill", sport_type: "Run", trainer: true, start_date: new Date(t0 + 2000).toISOString(), map: { summary_polyline: "" } },
];

function mockStrava() {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (url.endsWith("/oauth/token")) {
      const body = JSON.parse(String(init?.body));
      if (body.grant_type === "authorization_code" && body.code === "bad") return json({ message: "Bad" }, 400);
      return json({ access_token: "at", refresh_token: "rt", expires_at: Math.floor(Date.now() / 1000) + 3600, athlete: { id: body.code === "other" ? 99 : 42, firstname: "Ninja" } });
    }
    if (url.includes("/athlete/activities")) return json(activities);
    if (url.includes("/activities/1/streams")) return json({ latlng: { data: latlng }, time: { data: time }, heartrate: { data: time.map(() => 150) }, altitude: { data: time.map((t) => 5 + t / 60) } });
    if (url.match(/\/activities\/1$/)) return json(activities[0]);
    if (url.endsWith("/oauth/deauthorize")) return json({});
    return json({ message: "not found" }, 404);
  }));
  return calls;
}

describe("Strava", () => {
  beforeAll(async () => {
    await dbm.ensureUser(me.id, "s@x.th", "S");
    await dbm.ensureUser(other.id, "o@x.th", "O");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("builds the authorize URL with read scope", () => {
    const u = new URL(strava.authorizeUrl("https://wing.test/api/strava/callback", "st"));
    expect(u.searchParams.get("client_id")).toBe("123");
    expect(u.searchParams.get("scope")).toContain("activity:read_all");
    expect(u.searchParams.get("state")).toBe("st");
  });

  it("connects, refuses missing scope, and keeps one Strava account per user", async () => {
    mockStrava();
    expect(await code(strava.connect(me.id, "ok", "read"))).toBe("STRAVA_SCOPE");
    expect(await code(strava.connect(me.id, "bad", "read,activity:read_all"))).toBe("STRAVA_AUTH_FAILED");
    const link = await strava.connect(me.id, "ok", "read,activity:read_all");
    expect(link.athlete_id).toBe(42);
    expect(await code(strava.connect(other.id, "ok", "read,activity:read_all"))).toBe("STRAVA_LINKED_ELSEWHERE");
  });

  it("imports only GPS runs, once", async () => {
    mockStrava();
    const r1 = await strava.syncUser(me);
    expect(r1).toMatchObject({ imported: 1, skipped: 2, checked: 3 });
    const runs = await dbm.mySessions(me.id, 10);
    expect(runs).toHaveLength(1);
    expect(Math.round(runs[0].distance_m / 100)).toBe(20);
    expect(runs[0].avg_hr).toBe(150);
    expect(runs[0].split_rows?.length).toBe(2);
    // Webhook for the same activity: already there.
    expect(await strava.syncOne(42, 1)).toBe("exists");
    expect(await strava.syncOne(7, 1)).toBe("unknown");
  });

  it("refreshes an expired token", async () => {
    const calls = mockStrava();
    await fake.doc(`strava_links/${me.id}`).update({ expires_at: 0, last_activity_at: null });
    await strava.syncUser(me);
    expect(calls.some((c) => c.startsWith("POST") && c.endsWith("/oauth/token"))).toBe(true);
  });

  it("verify token is stable and secret-derived", () => {
    expect(strava.verifyToken()).toHaveLength(32);
    expect(strava.verifyToken()).toBe(strava.verifyToken());
  });

  it("disconnects and frees the athlete", async () => {
    mockStrava();
    await strava.disconnect(me.id);
    expect(await strava.getLink(me.id)).toBeNull();
    const link = await strava.connect(other.id, "ok", "read,activity:read_all");
    expect(link.user_id).toBe(other.id);
    await strava.disconnectAthlete(42);
    expect(await strava.getLink(other.id)).toBeNull();
  });
});

async function code(p: Promise<unknown>) {
  try { await p; return "OK"; } catch (e) { return (e as Error).message; }
}
