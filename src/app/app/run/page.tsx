import { nowMs } from "@/lib/time";
import { requireUser } from "@/lib/auth";
import { C, getDoc, getEvent, getGroup, getPrefs, getRegistration, getRoute, isGroupMember, myAppointments, myGroups, myRegistrations, type RaceResult } from "@/lib/db";
import { RunTracker, type RunChoice, type RunContext } from "./run-tracker";

export const metadata = { title: "วิ่ง" };

export default async function RunPage({ searchParams }: { searchParams: Promise<{ registration?: string; group?: string; free?: string; day?: string }> }) {
  const user = await requireUser("/app/run");
  const sp = await searchParams;
  const now = nowMs();
  const [prefs, allRegs, allGroups, myDays] = await Promise.all([getPrefs(user.id), myRegistrations(user.id), myGroups(user.id), myAppointments(user.id, new Date(now - 10 * 3600e3).toISOString(), new Date(now + 3 * 3600e3).toISOString())]);
  const alerts = { km: prefs.km_split, vibrate: prefs.vibrate, goal: prefs.goal };

  // What this run can count towards (shown in the "record for" menu).
  const choices: RunChoice[] = [
    { href: "/app/run", title: "บันทึกส่วนตัว", sub: "เก็บเป็นประวัติ ไม่นับเข้างานใด", kind: "free" },
    ...allRegs
      .filter((r) => r.status === "registered" && r.distance && ["published", "registration_closed", "ongoing"].includes(r.event.status) && Date.parse(r.event.start_at) - (r.event.event_type === "onsite" ? 2 * 3600e3 : 0) <= now && Date.parse(r.event.end_at) >= now)
      .map((r) => ({ href: `/app/run?registration=${r.id}`, title: r.event.name, sub: `${r.distance!.label} · ผลนับเข้างานนี้`, kind: "registration" as const })),
    ...allGroups
      .filter((g) => Math.abs(Date.parse(g.start_at) - now) <= 12 * 3600e3)
      .map((g) => ({ href: `/app/run?group=${g.id}`, title: g.name, sub: "วิ่งกลุ่ม · ผลขึ้นในสรุปกลุ่ม", kind: "group" as const })),
    ...myDays
      .filter((a) => (a.owner_id === user.id || a.my_invite?.status === "accepted") && Date.parse(a.start_at) - 3 * 3600e3 <= now)
      .map((a) => ({ href: `/app/run?day=${a.id}`, title: a.title, sub: `นัดวิ่ง ${new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(a.start_at))} · ผลขึ้นในสรุปวันนั้น`, kind: "day" as const })),
  ];

  let ctx: RunContext = { kind: "free", id: null, title: "บันทึกส่วนตัว", subtitle: "ไม่นับเข้างานใด", targetM: null, accumulate: false, priorM: 0, href: "/app/run" };
  let planned: [number, number][] = [];
  let checkpoints: { lat: number; lng: number; name: string }[] = [];
  let notice: string | null = null;

  if (sp.registration) {
    const r = await getRegistration(sp.registration);
    const ev = r && r.user_id === user.id && r.status === "registered" ? await getEvent(r.event_id) : null;
    const d = ev?.distances.find((x) => x.id === r!.distance_id);
    if (r && ev && d) {
      const [res, route] = await Promise.all([getDoc<RaceResult>(C.results, r.id), getRoute(d.id)]);
      ctx = {
        kind: "registration", id: r.id, title: ev.name, subtitle: `${d.label} · ${ev.competition_type === "distance" ? "สะสมระยะ" : "Race"}`,
        targetM: d.distance_m, accumulate: ev.competition_type === "distance", priorM: ev.competition_type === "distance" ? Number(res?.distance_m ?? 0) : 0,
        href: `/app/run?registration=${r.id}`,
      };
      if (route) {
        planned = route.path.map((p) => [p.lng, p.lat]);
        checkpoints = route.checkpoints.map((c) => ({ lat: c.lat, lng: c.lng, name: c.name }));
      }
      if (!choices.some((c) => c.href === ctx.href)) notice = `ยังไม่ถึงช่วงเวลาวิ่งของ ${ev.name} (${new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(ev.start_at))})`;
    } else notice = "ไม่พบการสมัครนี้ บันทึกเป็นการวิ่งส่วนตัวแทน";
  } else if (sp.day) {
    const a = myDays.find((x) => x.id === sp.day);
    if (a) ctx = { kind: "day", id: a.id, title: a.title, subtitle: "นัดวิ่ง", targetM: a.target_m, accumulate: false, priorM: 0, href: `/app/run?day=${a.id}` };
    else notice = "นัดนี้ยังไม่ถึงเวลา หรือคุณยังไม่ได้จอย บันทึกเป็นการวิ่งส่วนตัวแทน";
  } else if (sp.group) {
    const g = (await isGroupMember(user.id, sp.group)) ? await getGroup(sp.group) : null;
    if (g) ctx = { kind: "group", id: g.id, title: g.name, subtitle: "วิ่งกลุ่ม", targetM: g.target_m, accumulate: false, priorM: 0, href: `/app/run?group=${g.id}` };
    else notice = "คุณยังไม่ได้อยู่ในกลุ่มนี้";
  }

  return <RunTracker ctx={ctx} alerts={alerts} choices={choices} planned={planned} checkpoints={checkpoints} notice={notice} locked={ctx.kind === "registration" && !choices.some((c) => c.href === ctx.href)} />;
}
