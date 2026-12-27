"use client";
import { useActionState, useState } from "react";
import { importEventLink, type ImportState, type OrgState } from "@/app/actions/org";
import { Alert, Field, inputLight } from "@/components/ui";
import { Submit } from "@/components/submit";
import { shrinkImage } from "@/lib/upload-client";

type Defaults = { reg_start_at: string; reg_end_at: string; start_at: string; end_at: string };

// Short form: name, type, dates, distances, details and a banner. Everything else is optional and folded away.
// No route drawing needed; organizers can add a route later.
export function NewEventForm({ action, orgId, categories, d }: { action: (s: OrgState, f: FormData) => Promise<OrgState>; orgId: string; categories: { id: string; name: string }[]; d: Defaults }) {
  const [state, formAction] = useActionState(action, {});
  const [type, setType] = useState<"virtual" | "onsite">("virtual");
  const [banner, setBanner] = useState<{ blob: Blob; url: string } | null>(null);
  const [bannerErr, setBannerErr] = useState<string | null>(null);
  const [busyImg, setBusyImg] = useState(false);
  const sel = `${inputLight} pr-8`;
  // Paste a link: the page's own metadata fills the form, the organizer checks and edits it.
  const [link, setLink] = useState("");
  const [imp, setImp] = useState<{ busy: boolean; msg: string | null; ok: boolean }>({ busy: false, msg: null, ok: false });
  const [pre, setPre] = useState<NonNullable<ImportState["data"]> | null>(null);
  const local = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 16) : null);
  async function runImport() {
    if (!link.trim()) return;
    setImp({ busy: true, msg: null, ok: false });
    const r = await importEventLink(orgId, link.trim()).catch(() => ({ error: "เปิดลิงก์นี้ไม่ได้ตอนนี้ ลองอีกครั้ง" }) as ImportState);
    if (!r.data) { setImp({ busy: false, msg: r.error ?? "อ่านข้อมูลไม่ได้", ok: false }); return; }
    setPre(r.data);
    if (r.data.location_name) setType("onsite");
    if (r.data.imageData) {
      const blob = await (await fetch(r.data.imageData)).blob();
      await pick(new File([blob], "banner", { type: blob.type }));
    }
    const got = [r.data.name && "ชื่องาน", r.data.start_at && "วันที่", r.data.location_name && "สถานที่", r.data.distances.length && "ระยะ", r.data.imageData && "รูป", r.data.description && "รายละเอียด"].filter(Boolean);
    setImp({ busy: false, ok: true, msg: `ได้${got.join(" ")}มาแล้ว ตรวจและแก้ให้ถูกก่อนสร้าง${r.data.start_at ? "" : " · หน้านี้ไม่บอกวันงาน กรอกวันเอง"}` });
  }
  const k = pre ? pre.url : "blank";

  async function pick(f?: File) {
    if (!f) return;
    setBusyImg(true);
    setBannerErr(null);
    try {
      const blob = await shrinkImage(f, 1600);
      if (banner) URL.revokeObjectURL(banner.url);
      setBanner({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setBannerErr("อ่านรูปนี้ไม่ได้ ลองเลือกรูป JPG หรือ PNG");
    } finally {
      setBusyImg(false);
    }
  }

  const submit = (fd: FormData) => {
    fd.delete("banner_pick");
    if (banner) fd.set("banner", new File([banner.blob], "banner.jpg", { type: "image/jpeg" }));
    return formAction(fd);
  };

  return (
    <form action={submit} className="flex flex-col gap-5 rounded-2xl border border-line-light bg-white p-5">
      <input type="hidden" name="organizer_id" value={orgId} />
      <input type="hidden" name="event_type" value={type} />
      <input type="hidden" name="source_url" value={pre?.url ?? ""} />

      <div className="flex flex-col gap-2 rounded-xl bg-bg-light p-3.5">
        <span className="text-sm font-medium">มีหน้างานอยู่แล้ว? วางลิงก์เพื่อดึงข้อมูล</span>
        <div className="flex gap-2">
          <input type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://… หน้ารายละเอียดงานของผู้จัด" className={`${inputLight} min-w-0 flex-1`} />
          <button type="button" onClick={runImport} disabled={imp.busy || !link.trim()} className="shrink-0 rounded-xl bg-royal px-4 text-sm font-semibold text-white disabled:opacity-50">{imp.busy ? "กำลังดึง…" : "ดึงข้อมูล"}</button>
        </div>
        {imp.msg && <span role="status" className={`text-xs ${imp.ok ? "text-slate-muted" : "text-bad"}`}>{imp.msg}</span>}
        <span className="text-xs text-slate-muted">ใช้ลิงก์ของผู้จัดงานเอง และใช้รูปเมื่อได้รับอนุญาตจากเจ้าของ บางเว็บไม่อนุญาตให้ดึงข้อมูล</span>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">แบนเนอร์</span>
        <label className="relative flex aspect-[16/7] w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[#cbd3e1] bg-bg-light text-sm text-slate-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {banner ? <img src={banner.url} alt="ตัวอย่างแบนเนอร์" className="absolute inset-0 h-full w-full object-cover" /> : <span>{busyImg ? "กำลังเตรียมรูป…" : "แตะเพื่อเลือกรูปแบนเนอร์ (แนวนอน 16:9)"}</span>}
          <input name="banner_pick" type="file" accept="image/*" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 opacity-0" />
        </label>
        {banner && <button type="button" onClick={() => { URL.revokeObjectURL(banner.url); setBanner(null); }} className="w-fit text-sm text-bad">ลบรูป</button>}
        {bannerErr && <span role="alert" className="text-xs text-bad">{bannerErr}</span>}
      </div>

      <Field dark={false} label="ชื่อกิจกรรม"><input key={k} name="name" required minLength={3} maxLength={160} defaultValue={pre?.name ?? ""} placeholder="เช่น Bangkok Night Run 2027" className={inputLight} /></Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">รูปแบบงาน</legend>
        <div className="grid grid-cols-2 gap-2">
          {([["virtual", "Virtual Run", "วิ่งที่ไหนก็ได้ บันทึกด้วย GPS"], ["onsite", "On-site", "วิ่งพร้อมกันที่สถานที่จัดงาน"]] as const).map(([k, l, h]) => (
            <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)} className={`flex flex-col rounded-xl border-[1.5px] px-3.5 py-3 text-left ${type === k ? "border-royal bg-[#eef3ff]" : "border-[#cbd3e1]"}`}>
              <span className="font-semibold">{l}</span><span className="text-xs text-slate-muted">{h}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field dark={false} label={type === "virtual" ? "เริ่มนับการวิ่ง" : "วันเวลาเริ่มงาน"}><input key={k} name="start_at" type="datetime-local" required defaultValue={local(pre?.start_at ?? null) ?? d.start_at} className={inputLight} /></Field>
        <Field dark={false} label={type === "virtual" ? "ปิดส่งผล" : "วันเวลาจบงาน"}><input key={k} name="end_at" type="datetime-local" required defaultValue={local(pre?.end_at ?? null) ?? (pre?.start_at ? local(new Date(Date.parse(pre.start_at) + 6 * 3600e3).toISOString()) : null) ?? d.end_at} className={inputLight} /></Field>
      </div>
      {type === "onsite" && <Field dark={false} label="สถานที่"><input key={k} name="location_name" maxLength={200} defaultValue={pre?.location_name ?? ""} placeholder="เช่น สวนลุมพินี ประตู 1" className={inputLight} /></Field>}
      <Field dark={false} label="ระยะ (กม.)" hint="คั่นด้วยจุลภาค เช่น 5, 10, 21.1"><input key={k} name="distances" required defaultValue={pre?.distances.length ? pre.distances.join(", ") : "5, 10"} className={inputLight} /></Field>
      <Field dark={false} label="รายละเอียดกิจกรรม"><textarea key={k} name="description" defaultValue={pre?.description ?? ""} rows={5} maxLength={5000} placeholder="ชวนวิ่งอะไร ได้อะไร ข้อมูลที่นักวิ่งควรรู้" className={`${inputLight} py-2`} /></Field>

      <details className="rounded-xl border border-line-light px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">ตัวเลือกเพิ่มเติม (ไม่บังคับ)</summary>
        <div className="mt-4 flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field dark={false} label="เปิดรับสมัคร"><input name="reg_start_at" type="datetime-local" required defaultValue={d.reg_start_at} className={inputLight} /></Field>
            <Field dark={false} label="ปิดรับสมัคร"><input name="reg_end_at" type="datetime-local" required defaultValue={d.reg_end_at} className={inputLight} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field dark={false} label="การแข่งขัน"><select name="competition_type" defaultValue="distance" className={sel}><option value="distance">สะสมระยะ</option><option value="race">Race (จับเวลา)</option></select></Field>
            <Field dark={false} label="หมวดหมู่"><select name="category_id" defaultValue="" className={sel}><option value="">ไม่ระบุ</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field dark={false} label="รับสูงสุด (คน)" hint="ว่าง = ไม่จำกัด"><input name="max_participants" type="number" min={1} className={inputLight} /></Field>
          </div>
          <Field dark={false} label="รหัสกิจกรรม" hint="ว่างไว้ ระบบสร้างให้ · ใช้นำหน้าเลขสมัคร"><input name="code" pattern="[A-Za-z0-9]{3,8}" className={`${inputLight} uppercase`} /></Field>
          <Field dark={false} label="กติกา"><textarea name="rules" rows={3} maxLength={5000} className={`${inputLight} py-2`} /></Field>
        </div>
      </details>

      <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" name="submit_now" defaultChecked className="h-5 w-5 accent-[#1f4fd8]" />ส่งให้ Admin อนุมัติทันที</label>
      {state.error && <Alert dark={false} tone="bad">{state.error}</Alert>}
      <div className="flex justify-end"><Submit tone="blue" pendingText="กำลังสร้าง…" disabled={busyImg}>สร้างกิจกรรม</Submit></div>
    </form>
  );
}
