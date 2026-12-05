"use client";
import { useActionState, useMemo, useState } from "react";
import { createAppointment, createRunPlan, type ApptState } from "@/app/actions/social";
import { Alert, Field, inputDark } from "@/components/ui";
import { Submit } from "@/components/submit";
import { RUN_TYPES } from "@/lib/sports";
import { CalendarDayIcon, CalendarMonthIcon, PinIcon, RepeatIcon } from "@/components/icons";

type Friend = { user_id: string; display_name: string };
type Kind = "once" | "daily" | "weekly" | "monthly";
type Row = { run_type: string | null; km: string; pace: string; place?: string };

const KINDS: { id: Kind; label: string; hint: string }[] = [
  { id: "once", label: "ครั้งเดียว", hint: "นัดวันเดียว" },
  { id: "daily", label: "รายวัน", hint: "ตั้งทีละวัน" },
  { id: "weekly", label: "รายสัปดาห์", hint: "ซ้ำทุกสัปดาห์" },
  { id: "monthly", label: "รายเดือน", hint: "ซ้ำทุกเดือน" },
];
const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const WEEKDAYS_FULL = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const DEFAULT_PACE: Record<string, string> = { easy: "7:00", long: "7:15", tempo: "5:45", interval: "5:15", recovery: "7:45", race: "5:30" };
const DEFAULT_KM: Record<string, string> = { easy: "5", long: "12", tempo: "6", interval: "5", recovery: "3", race: "10" };

const paceSec = (v: string) => {
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(v.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const dayLabel = (d: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${d}T00:00:00Z`));

// One row editor: workout type chips, km, pace.
function RowEditor({ label, row, onChange, onRemove, placeHint }: { label: string; row: Row; onChange: (r: Row) => void; onRemove?: () => void; placeHint?: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-ink-2 p-3">
      <div className="flex items-center justify-between">
        <span className="font-semibold">{label}</span>
        {onRemove && <button type="button" onClick={onRemove} className="text-xs text-muted">พัก (ไม่วิ่ง)</button>}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {RUN_TYPES.map((t) => (
          <button key={t.id} type="button" aria-pressed={row.run_type === t.id}
            onClick={() => onChange({ run_type: t.id, km: row.km || DEFAULT_KM[t.id], pace: DEFAULT_PACE[t.id] })}
            className={`min-h-10 truncate rounded-xl border px-1 text-[13px] ${row.run_type === t.id ? "border-lime bg-lime font-semibold text-ink" : "border-line-2 text-soft"}`}>{t.label.replace(" / ทำเวลา", "")}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">ระยะ
          <span className="relative">
            <input inputMode="decimal" value={row.km} onChange={(e) => onChange({ ...row, km: e.target.value.replace(/[^\d.]/g, "") })} placeholder="5" className={`${inputDark} h-12 w-full pr-12 text-center font-display text-lg`} />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">กม.</span>
          </span>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">เพซ
          <span className="relative">
            <input inputMode="numeric" value={row.pace} onChange={(e) => onChange({ ...row, pace: e.target.value.replace(/[^\d:]/g, "").slice(0, 5) })} placeholder="6:30" className={`${inputDark} h-12 w-full pr-12 text-center font-display text-lg ${row.pace && paceSec(row.pace) === null ? "border-[#ff8a8a]" : ""}`} />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">/กม.</span>
          </span>
        </label>
      </div>
      {placeHint !== undefined && (
        <label className="flex flex-col gap-1 text-xs text-muted">สถานที่วันนี้
          <span className="relative">
            <PinIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={row.place ?? ""} onChange={(e) => onChange({ ...row, place: e.target.value.slice(0, 160) })} placeholder={placeHint || "เช่น สวนลุมพินี ประตู 2"} className={`${inputDark} h-11 w-full pl-9 text-[15px]`} />
          </span>
        </label>
      )}
    </div>
  );
}

export function NewAppointment({ defaultStart, friends, openInitially, defaultPublic, crewId, crewName }: { defaultStart: string; friends: Friend[]; openInitially: boolean; defaultPublic?: boolean; crewId?: string; crewName?: string }) {
  const [open, setOpen] = useState(openInitially);
  const [kind, setKind] = useState<Kind | null>(null);
  const [onceState, onceAction] = useActionState<ApptState, FormData>(createAppointment, {});
  const [planState, planAction] = useActionState<ApptState, FormData>(createRunPlan, {});
  const today = defaultStart.slice(0, 10);
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [vis, setVis] = useState<"friends" | "public" | "crew">(crewId ? "crew" : defaultPublic ? "public" : "friends");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, 27));
  const [time, setTime] = useState("06:00");
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [onceRow, setOnceRow] = useState<Row>({ run_type: "easy", km: "5", pace: "7:00" });

  const pickKind = (k: Kind) => {
    setKind(k);
    setRows({});
    setTo(addDays(from, k === "daily" ? 6 : k === "weekly" ? 27 : 89));
  };

  // Keys for the current kind: each date (daily, max 31), each weekday, each day of month.
  const dailyDates = useMemo(() => {
    if (kind !== "daily" || !from || !to || to < from) return [];
    const out: string[] = [];
    for (let d = from; d <= to && out.length < 31; d = addDays(d, 1)) out.push(d);
    return out;
  }, [kind, from, to]);

  const setRow = (k: string, r: Row | null) => setRows((s) => { const n = { ...s }; if (r) n[k] = r; else delete n[k]; return n; });
  const toggle = (k: string) => setRow(k, rows[k] ? null : { run_type: "easy", km: "5", pace: "7:00" });

  const count = useMemo(() => {
    if (!kind || kind === "once" || to < from) return 0;
    let n = 0;
    for (let d = from; d <= to && n < 120; d = addDays(d, 1)) {
      const day = new Date(`${d}T00:00:00Z`);
      const k = kind === "daily" ? d : kind === "weekly" ? String(day.getUTCDay()) : String(day.getUTCDate());
      if (rows[k]) n++;
    }
    return n;
  }, [kind, from, to, rows]);

  const badPace = Object.values(rows).some((r) => r.pace && paceSec(r.pace) === null);
  const payload = JSON.stringify({
    title, location, visibility: vis, kind, from, to, time, invite: [...picked], crew_id: crewId ?? null,
    rows: Object.entries(rows).map(([key, r]) => ({ key, run_type: r.run_type, target_m: r.km ? Math.round(Number(r.km) * 1000) : null, target_pace: paceSec(r.pace), location: r.place?.trim() || null })),
  });

  if (!open) return <button type="button" onClick={() => setOpen(true)} className="min-h-12 rounded-full bg-lime font-semibold text-ink">{crewId ? "+ ลงตารางวิ่งให้แก๊ง" : "+ นัดวิ่ง / ตารางวิ่ง"}</button>;

  const head = (
    <div className="flex items-center justify-between">
      <h3 className="font-semibold">{kind ? (kind === "once" ? "นัดวิ่งครั้งเดียว" : `ตารางวิ่ง${KINDS.find((k) => k.id === kind)!.label}`) : "นัดวิ่งแบบไหน"}</h3>
      <div className="flex gap-3 text-sm text-muted">
        {kind && <button type="button" onClick={() => setKind(null)}>‹ เปลี่ยนแบบ</button>}
        <button type="button" onClick={() => { setOpen(false); setKind(null); }}>ปิด</button>
      </div>
    </div>
  );

  // Step 1: choose the kind.
  if (!kind) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
        {head}
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <button key={k.id} type="button" onClick={() => pickKind(k.id)} className="flex min-h-[112px] flex-col justify-between gap-3 rounded-2xl border-[1.5px] border-line-2 bg-ink-2 p-3.5 text-left active:border-lime">
              <span className="flex size-11 items-center justify-center rounded-full bg-lime-soft text-lime">
                {k.id === "once" ? <PinIcon size={22} /> : k.id === "daily" ? <CalendarDayIcon size={22} /> : k.id === "weekly" ? <RepeatIcon size={22} /> : <CalendarMonthIcon size={22} />}
              </span>
              <span><span className="block font-semibold leading-tight">{k.label}</span><span className="mt-0.5 block text-xs leading-snug text-muted">{k.hint}</span></span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const common = (
    <>
      <Field label={kind === "once" ? "ชื่อนัด" : "ชื่อตาราง"}><input name="title" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={100} placeholder={kind === "once" ? "เช่น วิ่งเย็นวันพุธ" : "เช่น ซ้อมมินิมาราธอน ธ.ค."} className={inputDark} /></Field>
      <Field label={kind === "once" ? "สถานที่ (ไม่บังคับ)" : "สถานที่หลัก (แต่ละวันเปลี่ยนได้ด้านล่าง)"}><input name="location" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={160} className={inputDark} /></Field>
    </>
  );
  const social = crewId ? (
    <fieldset><legend className="mb-2 text-sm font-medium">ใครจอยได้</legend>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink-2 p-1">{([["crew", "เฉพาะสมาชิกแก๊ง"], ["public", "ชวนทุกคน"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={vis === k} onClick={() => setVis(k)} className={`h-10 rounded-lg text-[13px] ${vis === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{l}</button>)}</div>
      <p className="mt-1.5 text-xs text-muted">{vis === "public" ? "ขึ้นในหน้ากิจกรรม › ชวนกันวิ่งด้วย คนนอกกดจอยแล้วจะเข้าแก๊งให้อัตโนมัติ (ถ้าแก๊งเปิดสาธารณะ)" : `สมาชิก ${crewName ?? "แก๊ง"} ได้แจ้งเตือนและกดจอยแต่ละวันได้`}</p>
    </fieldset>
  ) : (
    <>
      <fieldset><legend className="mb-2 text-sm font-medium">ชวนเพื่อน (เฉพาะคนที่ติดตามกันทั้งสองฝ่าย)</legend>
        {friends.length === 0 ? <p className="text-xs text-muted">ยังไม่มีเพื่อนที่ติดตามกันทั้งสองฝ่าย</p> : (
          <div className="flex flex-wrap gap-2">{friends.map((f) => {
            const on = picked.has(f.user_id);
            return (
              <label key={f.user_id} className={`flex min-h-10 cursor-pointer items-center rounded-full border-[1.5px] px-3.5 text-[13px] ${on ? "border-lime bg-lime-soft text-lime" : "border-line-2"}`}>
                <input type="checkbox" name="invite" value={f.user_id} checked={on} onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(f.user_id)) n.delete(f.user_id); else n.add(f.user_id); return n; })} className="sr-only" />
                {on ? "✓ " : ""}{f.display_name}
              </label>
            );
          })}</div>
        )}
      </fieldset>
      <input type="hidden" name="visibility" value={vis} />
      <fieldset><legend className="mb-2 text-sm font-medium">ใครเห็น</legend>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink-2 p-1">{([["friends", "เฉพาะเพื่อน"], ["public", "ชวนทุกคน"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={vis === k} onClick={() => setVis(k)} className={`h-10 rounded-lg text-[13px] ${vis === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{l}</button>)}</div>
        <p className="mt-1.5 text-xs text-muted">{vis === "public" ? "ขึ้นในหน้ากิจกรรม › ชวนกันวิ่ง ใครก็กดจอยได้ ไม่ต้องรออนุมัติ" : "เห็นเฉพาะเพื่อนที่ชวน"}</p>
      </fieldset>
    </>
  );

  // Single appointment (for a crew it's a one-day schedule, so members can join it).
  if (kind === "once" && crewId) {
    const onceDate = from, onePayload = JSON.stringify({
      title, location, visibility: vis, kind: "daily", from: onceDate, to: onceDate, time, invite: [], crew_id: crewId,
      rows: [{ key: onceDate, run_type: onceRow.run_type, target_m: onceRow.km ? Math.round(Number(onceRow.km) * 1000) : null, target_pace: paceSec(onceRow.pace), location: null }],
    });
    return (
      <form action={planAction} className="flex flex-col gap-3.5 rounded-2xl border border-line bg-card p-4">
        {head}
        <input type="hidden" name="plan" value={onePayload} />
        {common}
        <div className="grid grid-cols-2 gap-2">
          <Field label="วันที่"><input type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} className={`${inputDark} h-12 w-full min-w-0 text-[15px]`} /></Field>
          <Field label="เวลา"><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${inputDark} h-12 w-full min-w-0 text-[15px]`} /></Field>
        </div>
        <RowEditor label="วิ่งอะไร" row={onceRow} onChange={setOnceRow} />
        {social}
        {planState.error && <Alert tone="bad">{planState.error}</Alert>}
        {planState.ok && <Alert tone="ok">{planState.ok}</Alert>}
        <Submit className="min-h-13 font-display text-lg" disabled={title.trim().length < 2}>ลงนัดให้แก๊ง</Submit>
      </form>
    );
  }
  if (kind === "once") {
    return (
      <form action={onceAction} className="flex flex-col gap-3.5 rounded-2xl border border-line bg-card p-4">
        {head}
        {common}
        <Field label="วันเวลา"><input name="start" type="datetime-local" required defaultValue={defaultStart} className={inputDark} /></Field>
        <input type="hidden" name="target" value={onceRow.km ? Math.round(Number(onceRow.km) * 1000) : ""} />
        <input type="hidden" name="run_type" value={onceRow.run_type ?? ""} />
        <input type="hidden" name="target_pace" value={paceSec(onceRow.pace) ?? ""} />
        <RowEditor label="วิ่งอะไร" row={onceRow} onChange={setOnceRow} />
        {social}
        {onceState.error && <Alert tone="bad">{onceState.error}</Alert>}
        {onceState.ok && <Alert tone="ok">{onceState.ok}</Alert>}
        <Submit className="min-h-13 font-display text-lg">บันทึกนัดและส่งคำชวน</Submit>
      </form>
    );
  }

  // Schedule: date range + which days + what to run each day.
  return (
    <form action={planAction} className="flex flex-col gap-3.5 rounded-2xl border border-line bg-card p-4">
      {head}
      <input type="hidden" name="plan" value={payload} />
      {common}
      <div className="grid grid-cols-2 gap-2">
        <Field label="ตั้งแต่"><input type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} className={`${inputDark} h-12 w-full min-w-0 text-[15px]`} /></Field>
        <Field label="ถึง"><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={`${inputDark} h-12 w-full min-w-0 text-[15px]`} /></Field>
        <Field label="เวลาวิ่ง"><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${inputDark} h-12 w-full min-w-0 text-[15px]`} /></Field>
        <div className="flex min-w-0 flex-col justify-end"><p className="flex h-12 items-center justify-center rounded-xl bg-ink-2 text-[13px] text-soft">{to >= from ? `${Math.round((Date.parse(to) - Date.parse(from)) / 86400e3) + 1} วัน` : "ช่วงไม่ถูกต้อง"}</p></div>
      </div>

      {kind === "weekly" && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">วิ่งวันไหนบ้าง (ทุกสัปดาห์)</legend>
          <div className="grid grid-cols-7 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button key={d} type="button" aria-pressed={Boolean(rows[String(d)])} onClick={() => toggle(String(d))} className={`aspect-square rounded-full text-sm font-semibold ${rows[String(d)] ? "bg-lime text-ink" : "border border-line-2 text-soft"}`}>{WEEKDAYS[d]}</button>
            ))}
          </div>
        </fieldset>
      )}
      {kind === "monthly" && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">วิ่งวันที่เท่าไหร่ (ทุกเดือน)</legend>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <button key={d} type="button" aria-pressed={Boolean(rows[String(d)])} onClick={() => toggle(String(d))} className={`aspect-square rounded-full text-sm ${rows[String(d)] ? "bg-lime font-semibold text-ink" : "border border-line-2 text-soft"}`}>{d}</button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted">เดือนที่ไม่มีวันนั้น (เช่น 31) จะข้ามไป</p>
        </fieldset>
      )}
      {kind === "daily" && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">แต่ละวันวิ่งอะไร {dailyDates.length >= 31 && <span className="text-xs font-normal text-muted">(สูงสุด 31 วัน)</span>}</legend>
          <div className="flex flex-col gap-2">
            {dailyDates.map((d) => rows[d] ? (
              <RowEditor key={d} label={dayLabel(d)} row={rows[d]} onChange={(r) => setRow(d, r)} onRemove={() => setRow(d, null)} placeHint={location ? `ใช้ "${location}"` : ""} />
            ) : (
              <button key={d} type="button" onClick={() => toggle(d)} className="flex min-h-11 items-center justify-between rounded-xl border border-dashed border-line-2 px-3 text-sm text-muted">
                <span>{dayLabel(d)} · พัก</span><span className="text-lime">+ วิ่งวันนี้</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {kind !== "daily" && Object.keys(rows).length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">แต่ละวันวิ่งอะไร</p>
          {Object.keys(rows).sort((a, b) => (kind === "weekly" ? ((Number(a) + 6) % 7) - ((Number(b) + 6) % 7) : Number(a) - Number(b))).map((k) => (
            <RowEditor key={k} label={kind === "weekly" ? `ทุกวัน${WEEKDAYS_FULL[Number(k)]}` : `ทุกวันที่ ${k}`} row={rows[k]} onChange={(r) => setRow(k, r)} onRemove={() => setRow(k, null)} placeHint={location ? `ใช้ "${location}"` : ""} />
          ))}
        </div>
      )}

      {social}
      <p className="rounded-xl bg-ink-2 px-3 py-2.5 text-sm">
        {count ? <>รวม <b className="text-lime">{count}</b> วันวิ่ง ระหว่าง {dayLabel(from)} – {dayLabel(to)}{count >= 120 ? " (สูงสุด 120 วัน)" : ""}</> : "ยังไม่ได้เลือกวันวิ่ง"}
      </p>
      {badPace && <Alert tone="bad">เพซต้องเป็นรูปแบบ นาที:วินาที เช่น 6:30</Alert>}
      {planState.error && <Alert tone="bad">{planState.error}</Alert>}
      {planState.ok && <Alert tone="ok">{planState.ok}</Alert>}
      <Submit className="min-h-13 font-display text-lg" disabled={!count || badPace || title.trim().length < 2}>{count ? `บันทึกตารางวิ่ง ${count} วัน` : "เลือกวันวิ่งก่อน"}</Submit>
    </form>
  );
}
