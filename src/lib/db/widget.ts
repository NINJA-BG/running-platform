import "server-only";
import { C, col, list, type WithId } from "./core";
import { profileByUsername } from "./users";
import { myAppointments } from "./social";
import { homeRaces, isNewRace } from "./races";
import type { RunSession } from "./types";

const DAY = 86400e3, BKK = 7 * 3600e3;
const bkkKey = (ms: number) => new Date(ms + BKK).toISOString().slice(0, 10);

/**
 * What a home-screen widget may show, only when the runner turned it on:
 * this week's km by day (Mon–Sun, Bangkok), the last run, and the next run they're going to.
 * Never places, routes, heart rate or other people.
 */
export async function widgetFeed(username: string, nowMs: number) {
  const p = await profileByUsername(username);
  if (!p || !p.widget_public) return null;
  const today = new Date(nowMs + BKK);
  const dow = (today.getUTCDay() + 6) % 7; // Mon = 0
  const weekStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - dow * DAY - BKK;
  const runs = await list<WithId<RunSession>>(
    col(C.sessions).where("user_id", "==", p.id).where("status", "==", "finished").where("started_at", ">=", new Date(weekStart - 28 * DAY).toISOString()).orderBy("started_at", "desc").limit(200),
  );
  const days = Array.from({ length: 7 }, (_, i) => ({ date: bkkKey(weekStart + i * DAY + BKK), m: 0 }));
  let weekM = 0, weekRuns = 0;
  for (const r of runs) {
    const t = Date.parse(r.started_at);
    if (t < weekStart) continue;
    const d = days.find((x) => x.date === bkkKey(t));
    if (d) { d.m += r.distance_m; weekM += r.distance_m; weekRuns++; }
  }
  const prev4 = runs.filter((r) => Date.parse(r.started_at) < weekStart).reduce((a, r) => a + r.distance_m, 0) / 4;
  const last = runs[0] ? { at: runs[0].started_at, m: Math.round(runs[0].distance_m), s: Math.round(runs[0].moving_seconds) } : null;
  const appts = await myAppointments(p.id, new Date(nowMs - 2 * 3600e3).toISOString(), new Date(nowMs + 14 * DAY).toISOString());
  const goingAll = appts
    .filter((a) => a.owner_id === p.id || a.my_invite?.status === "accepted")
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  const going = goingAll[0];
  const urlOf = (a: (typeof goingAll)[number]) => (a.crew_id ? `/app/crews/${a.crew_id}/day/${a.id}` : `/plan/${a.series_id ?? a.id}`);
  // Races from the Thai calendar: new ones first, then the soonest (the runner's province if set).
  const near = await homeRaces(p.city, nowMs, 8).catch(() => null);
  const races = (near?.races ?? []).map((r) => ({ title: r.title, date: r.start_date, end: r.end_date, province: r.province, km: r.distances_km.slice(0, 4), url: r.url, isNew: isNewRace(r, nowMs) }));
  return {
    name: p.display_name,
    races,
    racesNew: near?.fresh ?? 0,
    racesProvince: near?.province ?? null,
    today: bkkKey(nowMs),
    week: days.map((d) => ({ date: d.date, m: Math.round(d.m) })),
    weekM: Math.round(weekM),
    weekRuns,
    avgWeekM: Math.round(prev4),
    last,
    next: going ? { title: going.title, at: going.start_at, m: going.target_m ?? null, url: urlOf(going) } : null,
    // Runs I'm going to in the next 2 weeks (title, time, target), soonest first.
    upcoming: goingAll.slice(0, 10).map((a) => ({ title: a.title, at: a.start_at, m: a.target_m ?? null, url: urlOf(a) })),
  };
}
