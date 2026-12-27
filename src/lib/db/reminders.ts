import "server-only";
import type { DocumentReference } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { C, col, ref, getDoc, list, count, txGet, audit, fail, nowIso, type WithId } from "./core";
import { notify, notifCol, type Actor } from "./users";
import { refreshEventStatuses } from "./events";
import { ACTIVE_STATUSES, type Appointment, type EventDoc, type GroupMember, type GroupRun, type Invite, type RaceResult, type Registration } from "./types";

// Every scheduled thing (appointment, group run, event) gets up to three reminders. Only an admin sets
// when they go out (Admin › การแจ้งเตือน); runners cannot change it.
//   d1    – advance reminder, `advance_hours` before (sent any time inside that window if the scheduler was late)
//   m30   – `before_minutes` before
//   start – at the scheduled time (sent up to 20 minutes late if the scheduler was slow)
// Each stage is claimed in a transaction before sending, so two schedulers running at once never double-send.
export type Stage = "d1" | "m30" | "start";
export type ReminderConfig = {
  advance_enabled: boolean; advance_hours: number;
  before_enabled: boolean; before_minutes: number;
  start_enabled: boolean;
};
export const DEFAULT_REMINDERS: ReminderConfig = { advance_enabled: true, advance_hours: 24, before_enabled: true, before_minutes: 30, start_enabled: true };

const MIN = 60e3, HOUR = 60 * MIN;
const LATE_OK = 20 * MIN;
const MAX_ADVANCE_H = 72;

type Flags = { reminded_24h?: boolean; reminded_30m?: boolean; reminded_start?: boolean };

export function dueStage(startMs: number, f: Flags, now = Date.now(), cfg: ReminderConfig = DEFAULT_REMINDERS): Stage | null {
  const t = startMs - now;
  if (t <= 0) return cfg.start_enabled && t >= -LATE_OK && !f.reminded_start ? "start" : null;
  const before = cfg.before_enabled ? cfg.before_minutes * MIN : 0;
  if (cfg.before_enabled && t <= before + MIN) return f.reminded_30m ? null : "m30";
  // The advance reminder is skipped once we're close enough that the "before" one is about to go out.
  const floor = cfg.before_enabled ? before + 90 * MIN : 30 * MIN;
  if (cfg.advance_enabled && t <= cfg.advance_hours * HOUR && t > floor) return f.reminded_24h ? null : "d1";
  return null;
}

export function cleanReminderConfig(c: Partial<ReminderConfig>): ReminderConfig {
  const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  return {
    advance_enabled: Boolean(c.advance_enabled),
    advance_hours: num(c.advance_hours, 3, MAX_ADVANCE_H, 24),
    before_enabled: Boolean(c.before_enabled),
    before_minutes: num(c.before_minutes, 5, 120, 30),
    start_enabled: Boolean(c.start_enabled),
  };
}

export async function getReminderConfig(): Promise<ReminderConfig> {
  const d = await getDoc<ReminderConfig>(C.meta, "reminders");
  return d ? cleanReminderConfig({ ...DEFAULT_REMINDERS, ...d }) : DEFAULT_REMINDERS;
}

export async function saveReminderConfig(actor: Actor, input: Partial<ReminderConfig>) {
  if (actor.role !== "admin") fail("FORBIDDEN");
  const cfg = cleanReminderConfig(input);
  await ref(C.meta, "reminders").set({ ...cfg, updated_by: actor.id, updated_at: nowIso() });
  await audit(actor.id, "reminders.update", "meta", "reminders", cfg);
  return cfg;
}

const STAGE_FLAGS: Record<Stage, Flags> = {
  d1: { reminded_24h: true },
  m30: { reminded_24h: true, reminded_30m: true },
  start: { reminded_24h: true, reminded_30m: true, reminded_start: true },
};

// Atomically mark the stage as sent; returns false if another run already took it.
async function claim(r: DocumentReference, stage: Stage, now: number, cfg: ReminderConfig): Promise<boolean> {
  return db().runTransaction(async (tx) => {
    const cur = await txGet<{ start_at: string } & Flags>(tx, r);
    if (!cur || dueStage(Date.parse(cur.start_at), cur, now, cfg) !== stage) return false;
    tx.update(r, { ...STAGE_FLAGS[stage] });
    return true;
  });
}

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", ...opts }).format(new Date(iso));
const hm = (iso: string) => fmt(iso, { hour: "2-digit", minute: "2-digit", hour12: false }) + " น.";
const bkkDay = (ms: number) => new Date(ms + 7 * HOUR).toISOString().slice(0, 10);
const dayWord = (iso: string, now: number) => (bkkDay(Date.parse(iso)) === bkkDay(now) ? "วันนี้" : "พรุ่งนี้");
const minsLeft = (iso: string, now: number) => Math.max(1, Math.round((Date.parse(iso) - now) / MIN));

const advanceWord = (iso: string, now: number) => {
  const h = (Date.parse(iso) - now) / HOUR;
  if (h <= 24) return dayWord(iso, now);
  return `อีก ${Math.round(h / 24)} วัน`;
};

function text(kind: "appt" | "group" | "onsite" | "virtual", stage: Stage, name: string, at: string, where: string | null, now: number) {
  const place = where ? ` · ${where}` : "";
  const what = { appt: "นัดวิ่ง", group: "วิ่งกลุ่ม", onsite: "งานวิ่ง", virtual: "เริ่มส่งผลวิ่ง" }[kind];
  if (stage === "d1") return { title: `${what}${advanceWord(at, now)} ${hm(at)}`, body: `${name}${place}` };
  if (stage === "m30") return { title: `อีก ${minsLeft(at, now)} นาที ถึงเวลา${what}`, body: `${name} · ${hm(at)}${place}` };
  return {
    title: kind === "virtual" ? `เริ่มส่งผลได้แล้ว: ${name}` : `ถึงเวลา${what}แล้ว`,
    body: kind === "virtual" ? "กดเพื่อเริ่มวิ่งและบันทึกผล" : `${name}${place} · กดเพื่อเริ่มบันทึก`,
  };
}

export async function sendReminders(now = Date.now(), cfg?: ReminderConfig) {
  let n = 0;
  const conf = cfg ?? (await getReminderConfig());
  const iso = (ms: number) => new Date(ms).toISOString();
  const from = iso(now - LATE_OK), to = iso(now + Math.max(conf.advance_hours, 3) * HOUR);

  // Appointments: owner + everyone who has not declined.
  for (const a of await list<Appointment>(col(C.appointments).where("start_at", ">=", from).where("start_at", "<=", to))) {
    const stage = dueStage(Date.parse(a.start_at), a, now, conf);
    if (!stage || !(await claim(ref(C.appointments, a.id), stage, now, conf))) continue;
    const inv = await list<Invite>(col(C.invites).where("appointment_id", "==", a.id));
    const people = [a.owner_id, ...inv.filter((i) => i.status !== "declined").map((i) => i.user_id)];
    const m = text("appt", stage, a.title, a.start_at, a.location, now);
    const link = stage === "start" ? "/app/run" : "/app/calendar";
    for (const u of people) { await notify(u, "appointment", m.title, m.body, link, { appointment_id: a.id, stage }); n++; }
  }

  // Group runs: all members.
  for (const g of await list<GroupRun>(col(C.groups).where("start_at", ">=", from).where("start_at", "<=", to))) {
    const stage = dueStage(Date.parse(g.start_at), g, now, conf);
    if (!stage || !(await claim(ref(C.groups, g.id), stage, now, conf))) continue;
    const ms = await list<GroupMember>(col(C.groupMembers).where("group_id", "==", g.id));
    const m = text("group", stage, g.name, g.start_at, g.meeting_point, now);
    const link = stage === "start" ? `/app/run?group=${g.id}` : `/app/groups/${g.id}`;
    for (const x of ms) { await notify(x.user_id, "appointment", m.title, m.body, link, { group_id: g.id, stage }); n++; }
  }

  // Events: everyone registered, before the start time.
  const active = await list<EventDoc>(col(C.events).where("status", "in", ACTIVE_STATUSES));
  for (const e of active.filter((x) => x.start_at >= from && x.start_at <= to)) {
    const stage = dueStage(Date.parse(e.start_at), e, now, conf);
    if (!stage || !(await claim(ref(C.events, e.id), stage, now, conf))) continue;
    const regs = (await list<Registration>(col(C.registrations).where("event_id", "==", e.id))).filter((r) => r.status === "registered");
    const m = text(e.event_type === "virtual" ? "virtual" : "onsite", stage, e.name, e.start_at, e.event_type === "onsite" ? e.location_name : null, now);
    for (const r of regs) {
      const link = stage === "start" ? `/app/run?registration=${r.id}` : `/events/${e.id}`;
      await notify(r.user_id, "appointment", m.title, m.body, link, { event_id: e.id, stage });
      n++;
    }
  }

  n += await closingSoon(active, now);
  return n;
}

// Events closing within 24 hours where the runner has not finished.
async function closingSoon(active: WithId<EventDoc>[], now: number) {
  let n = 0;
  const nowS = new Date(now).toISOString(), in24 = new Date(now + 24 * HOUR).toISOString();
  for (const e of active.filter((x) => x.end_at >= nowS && x.end_at <= in24)) {
    const regs = (await list<Registration>(col(C.registrations).where("event_id", "==", e.id))).filter((r) => r.status === "registered");
    for (const r of regs) {
      const res = await getDoc<RaceResult>(C.results, r.id);
      if (res?.completed) continue;
      const already = await count(notifCol(r.user_id).where("data.registration_id", "==", r.id).limit(1));
      if (already) continue;
      const target = e.distances.find((d) => d.id === r.distance_id)?.distance_m ?? 0;
      const left = Math.max(target - (res?.distance_m ?? 0), 0) / 1000;
      await notify(r.user_id, "due", `ใกล้ปิดส่งผล: ${e.name}`, `เหลือไม่ถึง 24 ชม. ยังขาด ${left.toFixed(1)} กม.`, `/app/run?registration=${r.id}`, { registration_id: r.id });
      n++;
    }
  }
  return n;
}

// Runs the scheduled jobs at most once per `everyMs`, whoever calls it (external pinger, GitHub cron,
// or a page view). A lease document in Firestore makes concurrent callers skip instead of piling up.
export async function tick(now = Date.now(), everyMs = 55e3) {
  const lease = ref(C.meta, "scheduler");
  const got = await db().runTransaction(async (tx) => {
    const cur = await txGet<{ last_run: number }>(tx, lease);
    if (cur && now - cur.last_run < everyMs) return false;
    tx.set(lease, { last_run: now, at: new Date(now).toISOString() });
    return true;
  });
  if (!got) return { ran: false as const };
  const statuses = await refreshEventStatuses(now);
  const reminders = await sendReminders(now);
  // The Thai race calendar: syncRaces itself runs at most every 6 hours.
  const { syncRaces } = await import("./races");
  const races = await syncRaces(now).catch((e) => { console.error("race sync", e); return null; });
  return { ran: true as const, statuses, reminders, races };
}
