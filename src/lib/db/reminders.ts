import "server-only";
import type { DocumentReference } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { C, col, ref, getDoc, list, count, txGet, type WithId } from "./core";
import { notify, notifCol } from "./users";
import { refreshEventStatuses } from "./events";
import { ACTIVE_STATUSES, type Appointment, type EventDoc, type GroupMember, type GroupRun, type Invite, type RaceResult, type Registration } from "./types";

// Every scheduled thing (appointment, group run, event) gets up to three reminders:
//   d1    – the day before (any time 2–24 h ahead, so a late cron tick still sends it)
//   m30   – 30 minutes before
//   start – at the scheduled time (sent up to 20 minutes late if the scheduler was slow)
// Each stage is claimed in a transaction before sending, so two schedulers running at once never double-send.
export type Stage = "d1" | "m30" | "start";

const MIN = 60e3, HOUR = 60 * MIN;
const LATE_OK = 20 * MIN;

type Flags = { reminded_24h?: boolean; reminded_30m?: boolean; reminded_start?: boolean };

export function dueStage(startMs: number, f: Flags, now = Date.now()): Stage | null {
  const t = startMs - now;
  if (t <= 0) return t >= -LATE_OK && !f.reminded_start ? "start" : null;
  if (t <= 31 * MIN) return f.reminded_30m ? null : "m30";
  if (t > 2 * HOUR && t <= 24 * HOUR) return f.reminded_24h ? null : "d1";
  return null;
}

const STAGE_FLAGS: Record<Stage, Flags> = {
  d1: { reminded_24h: true },
  m30: { reminded_24h: true, reminded_30m: true },
  start: { reminded_24h: true, reminded_30m: true, reminded_start: true },
};

// Atomically mark the stage as sent; returns false if another run already took it.
async function claim(r: DocumentReference, stage: Stage, now: number): Promise<boolean> {
  return db().runTransaction(async (tx) => {
    const cur = await txGet<{ start_at: string } & Flags>(tx, r);
    if (!cur || dueStage(Date.parse(cur.start_at), cur, now) !== stage) return false;
    tx.update(r, { ...STAGE_FLAGS[stage] });
    return true;
  });
}

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", ...opts }).format(new Date(iso));
const hm = (iso: string) => fmt(iso, { hour: "2-digit", minute: "2-digit", hour12: false }) + " น.";
const bkkDay = (ms: number) => new Date(ms + 7 * HOUR).toISOString().slice(0, 10);
const dayWord = (iso: string, now: number) => (bkkDay(Date.parse(iso)) === bkkDay(now) ? "วันนี้" : "พรุ่งนี้");
const minsLeft = (iso: string, now: number) => Math.max(1, Math.round((Date.parse(iso) - now) / MIN));

function text(kind: "appt" | "group" | "onsite" | "virtual", stage: Stage, name: string, at: string, where: string | null, now: number) {
  const place = where ? ` · ${where}` : "";
  const what = { appt: "นัดวิ่ง", group: "วิ่งกลุ่ม", onsite: "งานวิ่ง", virtual: "เริ่มส่งผลวิ่ง" }[kind];
  if (stage === "d1") return { title: `${what}${dayWord(at, now)} ${hm(at)}`, body: `${name}${place}` };
  if (stage === "m30") return { title: `อีก ${minsLeft(at, now)} นาที ถึงเวลา${what}`, body: `${name} · ${hm(at)}${place}` };
  return {
    title: kind === "virtual" ? `เริ่มส่งผลได้แล้ว: ${name}` : `ถึงเวลา${what}แล้ว`,
    body: kind === "virtual" ? "กดเพื่อเริ่มวิ่งและบันทึกผล" : `${name}${place} · กดเพื่อเริ่มบันทึก`,
  };
}

export async function sendReminders(now = Date.now()) {
  let n = 0;
  const iso = (ms: number) => new Date(ms).toISOString();
  const from = iso(now - LATE_OK), to = iso(now + 24 * HOUR);

  // Appointments: owner + everyone who has not declined.
  for (const a of await list<Appointment>(col(C.appointments).where("start_at", ">=", from).where("start_at", "<=", to))) {
    const stage = dueStage(Date.parse(a.start_at), a, now);
    if (!stage || !(await claim(ref(C.appointments, a.id), stage, now))) continue;
    const inv = await list<Invite>(col(C.invites).where("appointment_id", "==", a.id));
    const people = [a.owner_id, ...inv.filter((i) => i.status !== "declined").map((i) => i.user_id)];
    const m = text("appt", stage, a.title, a.start_at, a.location, now);
    const link = stage === "start" ? "/app/run" : "/app/calendar";
    for (const u of people) { await notify(u, "appointment", m.title, m.body, link, { appointment_id: a.id, stage }); n++; }
  }

  // Group runs: all members.
  for (const g of await list<GroupRun>(col(C.groups).where("start_at", ">=", from).where("start_at", "<=", to))) {
    const stage = dueStage(Date.parse(g.start_at), g, now);
    if (!stage || !(await claim(ref(C.groups, g.id), stage, now))) continue;
    const ms = await list<GroupMember>(col(C.groupMembers).where("group_id", "==", g.id));
    const m = text("group", stage, g.name, g.start_at, g.meeting_point, now);
    const link = stage === "start" ? `/app/run?group=${g.id}` : `/app/groups/${g.id}`;
    for (const x of ms) { await notify(x.user_id, "appointment", m.title, m.body, link, { group_id: g.id, stage }); n++; }
  }

  // Events: everyone registered, before the start time.
  const active = await list<EventDoc>(col(C.events).where("status", "in", ACTIVE_STATUSES));
  for (const e of active.filter((x) => x.start_at >= from && x.start_at <= to)) {
    const stage = dueStage(Date.parse(e.start_at), e, now);
    if (!stage || !(await claim(ref(C.events, e.id), stage, now))) continue;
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
  return { ran: true as const, statuses, reminders };
}
