import "server-only";
import { db } from "@/lib/firebase/admin";
import { C, col, getDoc, getMany, list, ref, type WithId } from "./core";
import { notify } from "./users";

// Races from the PATRUNNING public calendar API (read-only, no key). Their terms: credit
// patrunning.com and link back to each event page. We keep no contact phone numbers.
export const PATRUNNING_API = "https://patrunning.com/wp-json/patrunning/v1/events";

export type Race = {
  source: "patrunning";
  source_id: number;
  title: string;
  url: string; // the PATRUNNING event page (credit + link back)
  register_url: string | null;
  start_date: string; // YYYY-MM-DD
  end_date: string;
  start_time: string | null;
  venue: string | null;
  province: string | null;
  province_slug: string | null;
  types: string[]; // event-run | free-run | trail-run
  is_free: boolean;
  is_trail: boolean;
  is_virtual: boolean;
  distances: string | null;
  distances_km: number[];
  organizer: string | null;
  image: string | null;
  reg_status: string | null;
  reg_close: string | null;
  modified: string;
  first_seen: string;
};

type Raw = Record<string, unknown>;
const str = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const https = (v: unknown) => { const s = str(v, 1000); return s && /^https:\/\//.test(s) ? s : null; };

export function toRace(r: Raw, now: string): Race | null {
  const id = Number(r.id), title = str(r.title ?? r.name, 200), start = str(r.start_date, 10);
  if (!Number.isFinite(id) || !title || !start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
  const end = str(r.end_date, 10);
  const prov = r.province as Raw | null | undefined;
  const types = Array.isArray(r.types) ? (r.types as Raw[]).map((t) => str(t?.slug, 40)).filter((x): x is string => Boolean(x)) : [];
  const reg = r.registration as Raw | null | undefined;
  const venue = str(r.venue, 200);
  const km = Array.isArray(r.distances_km) ? (r.distances_km as unknown[]).map(Number).filter((n) => n > 0 && n < 1000).slice(0, 12) : [];
  return {
    source: "patrunning", source_id: id, title,
    url: https(r.url) ?? `https://patrunning.com/?p=${id}`,
    register_url: https(r.register_url),
    start_date: start, end_date: end && /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : start,
    start_time: str(r.start_time, 10), venue,
    province: str(prov?.name, 80), province_slug: str(prov?.slug, 80),
    types, is_free: r.is_free === true, is_trail: r.is_trail === true,
    is_virtual: /virtual/i.test(`${venue ?? ""} ${str(r.distances) ?? ""}`) || str(prov?.slug) === "virtual-run",
    distances: str(r.distances, 200), distances_km: km,
    organizer: str(r.organizer, 120), image: https(r.image),
    reg_status: str(reg?.status, 40), reg_close: str(reg?.close_date, 25),
    modified: str(r.modified, 40) ?? now, first_seen: now,
  };
}

const bkkDay = (ms: number) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 10);

/** Pulls races changed since the last sync (all upcoming ones the first time), at most once every 6 hours. */
export async function syncRaces(now = Date.now(), { force = false, fetcher = fetch } = {}) {
  const metaRef = ref(C.meta, "races_sync");
  const meta = await getDoc<{ last_run: number; modified_since: string | null }>(C.meta, "races_sync");
  if (!force && meta && now - meta.last_run < 6 * 3600e3) return { ran: false as const };
  await metaRef.set({ last_run: now, modified_since: meta?.modified_since ?? null }, { merge: true });
  const nowIsoStr = new Date(now).toISOString();
  const params = new URLSearchParams({ from: bkkDay(now - 86400e3), to: bkkDay(now + 365 * 86400e3), per_page: "100" });
  if (meta?.modified_since) params.set("modified_since", meta.modified_since);
  let added = 0, updated = 0, newest = meta?.modified_since ?? null;
  for (let page = 1; page <= 30; page++) {
    params.set("page", String(page));
    const res = await fetcher(`${PATRUNNING_API}?${params}`, { headers: { accept: "application/json", "user-agent": "Wing/1.0 (+https://running-platform-self.vercel.app)" }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error("PATRUNNING_" + res.status);
    const rows = (await res.json()) as Raw[];
    if (!Array.isArray(rows) || !rows.length) break;
    const races = rows.map((r) => toRace(r, nowIsoStr)).filter((x): x is Race => Boolean(x));
    const ids = races.map((r) => `patrunning-${r.source_id}`);
    const existing = new Set((await getMany<Race>(C.races, ids)).map((x) => x.id));
    const batch = db().batch();
    races.forEach((r, i) => {
      const id = ids[i];
      if (existing.has(id)) { const { first_seen: _f, ...rest } = r; void _f; batch.set(ref(C.races, id), rest, { merge: true }); updated++; }
      else { batch.set(ref(C.races, id), r); added++; }
      if (!newest || r.modified > newest) newest = r.modified;
    });
    await batch.commit();
    if (rows.length < 100) break;
  }
  await metaRef.set({ last_run: now, modified_since: newest, at: nowIsoStr, added, updated }, { merge: true });
  // A first full import is not "new": only tell people about races added on later syncs.
  if (added > 0 && meta?.modified_since) await tellNewRaces(added);
  return { ran: true as const, added, updated };
}

async function tellNewRaces(n: number) {
  const fans = await list<WithId<{ race_new?: boolean }>>(col(C.prefs).where("race_new", "==", true).limit(500));
  for (const f of fans) await notify(f.id, "race_new", `มีงานวิ่งใหม่ ${n} งาน`, "จากปฏิทิน PATRUNNING · ดูวัน สถานที่ และระยะ", "/races").catch(() => {});
}

export type RaceFilter = { month?: string; province?: string; distance?: "5k" | "10k" | "half" | "full" | "ultra" | "trail" | "free" | "virtual"; q?: string };

const inBand = (km: number[], d: RaceFilter["distance"]) =>
  d === "5k" ? km.some((k) => k >= 3 && k < 8) : d === "10k" ? km.some((k) => k >= 8 && k < 15) : d === "half" ? km.some((k) => k >= 15 && k < 30) : d === "full" ? km.some((k) => k >= 30 && k <= 43) : d === "ultra" ? km.some((k) => k > 43) : true;

/** Upcoming races, soonest first, filtered in memory (no composite indexes). */
export async function listRaces(f: RaceFilter, nowMs = Date.now(), limit = 60) {
  const today = bkkDay(nowMs);
  const rows = await list<WithId<Race>>(col(C.races).where("end_date", ">=", today).orderBy("end_date").limit(1500));
  const q = f.q?.trim().toLowerCase();
  const out = rows
    .filter((r) => !f.month || (r.start_date <= `${f.month}-31` && r.end_date >= `${f.month}-01`))
    .filter((r) => !f.province || r.province_slug === f.province)
    .filter((r) => f.distance === "trail" ? r.is_trail : f.distance === "free" ? r.is_free : f.distance === "virtual" ? r.is_virtual : inBand(r.distances_km, f.distance))
    .filter((r) => !q || `${r.title} ${r.venue ?? ""} ${r.organizer ?? ""} ${r.province ?? ""}`.toLowerCase().includes(q))
    .sort((a, b) => (a.is_virtual === b.is_virtual ? a.start_date.localeCompare(b.start_date) : a.is_virtual ? 1 : -1));
  const provinces = [...new Map(rows.filter((r) => r.province_slug && r.province).map((r) => [r.province_slug!, r.province!])).entries()].sort((a, b) => a[1].localeCompare(b[1], "th"));
  return { races: out.slice(0, limit), total: out.length, provinces };
}

export const getRace = (id: string) => getDoc<Race>(C.races, id);
export const raceSyncInfo = () => getDoc<{ at?: string; added?: number; updated?: number }>(C.meta, "races_sync");

/** Races for the home page: the next ones in the runner's province if we know it, else the next ones anywhere (on-site first). */
export async function homeRaces(city: string | null | undefined, nowMs = Date.now(), n = 8) {
  const { races, provinces } = await listRaces({}, nowMs, 1500);
  const onsite = races.filter((r) => !r.is_virtual);
  const c = (city ?? "").replace(/^จังหวัด|^จ\.\s*/, "").trim().toLowerCase();
  const prov = c ? provinces.find(([slug, name]) => name.toLowerCase().includes(c) || c.includes(name.toLowerCase()) || slug === c) : undefined;
  const mine = prov ? onsite.filter((r) => r.province_slug === prov[0]) : [];
  return mine.length >= 2
    ? { races: mine.slice(0, n), province: prov![1], provinceSlug: prov![0] }
    : { races: onsite.slice(0, n), province: null, provinceSlug: null };
}
