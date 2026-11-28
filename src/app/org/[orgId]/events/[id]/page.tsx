import { requireOrgMember } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eventRegistrations, eventResults, getEvent, getEventRoutes, listCategories } from "@/lib/db";
import { StaffHead } from "@/components/staff-shell";
import { Alert, Badge, Empty } from "@/components/ui";
import { EventForm } from "@/components/event-form";
import { BannerUpload } from "@/components/banner-upload";
import { ResultsTable, resultNames, resultRows } from "@/components/results-table";
import { ConfirmButton } from "@/components/confirm-button";
import { addDistance, removeDistance, setEventStatus, updateEvent } from "@/app/actions/org";
import { EVENT_STATUS_TH, EVENT_STATUS_TONE, RESULT_STATUS_TH } from "@/components/status";
import { isoToBangkokLocal, km, thDate } from "@/lib/format";
import { ShareQr } from "@/components/share-qr";
import { absoluteUrl, qrSvg } from "@/lib/qr";

const NEXT: Record<string, [string, string, string?][]> = {
  draft: [["pending_approval", "ส่งให้ Admin อนุมัติ"]],
  pending_approval: [["draft", "ถอนกลับมาแก้ไข"]],
  published: [["registration_closed", "ปิดรับสมัครก่อนกำหนด", "ปิดรับสมัครตอนนี้? คนที่สมัครแล้วยังวิ่งได้"]],
  registration_closed: [["published", "เปิดรับสมัครอีกครั้ง"]],
  ongoing: [["completed", "จบงานตอนนี้", "จบงานตอนนี้? นักวิ่งจะส่งผลเพิ่มไม่ได้"]],
  completed: [["archived", "เก็บถาวร"]],
};

export default async function ManageEvent({ params, searchParams }: { params: Promise<{ orgId: string; id: string }>; searchParams: Promise<{ tab?: string; ok?: string; error?: string; created?: string; q?: string; banner?: string }> }) {
  const { orgId, id } = await params;
  await requireOrgMember(orgId);
  const sp = await searchParams;
  const tab = sp.tab ?? "details";
  const e = await getEvent(id);
  if (!e || e.organizer_id !== orgId) notFound();
  const base = `/org/${orgId}/events/${id}`;
  const [cats, routes] = await Promise.all([listCategories(), getEventRoutes(e)]);
  const dists = e.distances.map((d) => ({ distance_id: d.id, label: d.label, distance_m: d.distance_m, max_participants: d.max_participants, registered: e.dist_counts[d.id] ?? 0 }));
  const routeOf = new Map(routes.map((r) => [r.distance_id, r.checkpoints.length]));
  const loc = e.location;
  const tabs = [["details", "รายละเอียด"], ["distances", `ระยะและเส้นทาง (${dists.length})`], ["participants", "ผู้สมัคร"], ["results", "ผลการแข่งขัน"]] as const;
  const shareUrl = await absoluteUrl(`/events/${id}`);
  const shareSvg = await qrSvg(shareUrl);
  const isPublic = ["published", "registration_closed", "ongoing", "completed", "archived"].includes(e.status);
  const editable = ["draft", "pending_approval", "published", "registration_closed", "ongoing"].includes(e.status);

  return (
    <>
      <StaffHead title={e.name} sub={`${e.code} · ${thDate(e.start_at, true)} – ${thDate(e.end_at, true)}`}
        actions={<>
          <Badge tone={EVENT_STATUS_TONE[e.status]}>{EVENT_STATUS_TH[e.status]}</Badge>
          {["published", "registration_closed", "ongoing", "completed", "archived"].includes(e.status) && <Link href={`/events/${id}`} className="text-sm text-royal">ดูหน้าสาธารณะ</Link>}
        </>} />
      {sp.created && <div className="mb-4"><Alert dark={false} tone="ok">{e.status === "pending_approval" ? "สร้างกิจกรรมและส่งให้ Admin อนุมัติแล้ว ระบบจะแจ้งเตือนเมื่ออนุมัติ" : "สร้างกิจกรรมเป็นร่างแล้ว ตรวจรายละเอียดแล้วกด “ส่งให้ Admin อนุมัติ”"}</Alert></div>}
      {sp.banner === "failed" && <div className="mb-4"><Alert dark={false} tone="warn">อัปโหลดแบนเนอร์ไม่สำเร็จ ลองอัปโหลดใหม่ด้านล่าง</Alert></div>}
      {sp.ok && <div className="mb-4"><Alert dark={false} tone="ok">{sp.ok}</Alert></div>}
      {sp.error && <div className="mb-4"><Alert dark={false} tone="bad">{sp.error}</Alert></div>}
      {e.status === "draft" && e.reject_reason && <div className="mb-4"><Alert dark={false} tone="warn">Admin ส่งกลับให้แก้ไข: {e.reject_reason}</Alert></div>}

      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-line-light bg-white p-4">
        <span className="mr-2 text-sm text-slate-muted">สถานะ: <b className="text-slate-ink">{EVENT_STATUS_TH[e.status]}</b></span>
        {(NEXT[e.status] ?? []).map(([to, label, confirm]) => (
          <form key={to} action={setEventStatus}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={to} /><input type="hidden" name="back" value={base} />
            {confirm ? <ConfirmButton message={confirm} className="h-10 rounded-lg border border-[#cbd3e1] bg-white px-4 text-sm">{label}</ConfirmButton>
              : <button className={`h-10 rounded-lg px-4 text-sm font-semibold ${to === "pending_approval" ? "bg-royal text-white" : "border border-[#cbd3e1] bg-white"}`}>{label}</button>}
          </form>
        ))}
        {e.status === "pending_approval" && <span className="text-xs text-slate-muted">รอ Admin ตรวจ ระบบจะแจ้งเตือนเมื่ออนุมัติ</span>}
        {["published", "ongoing"].includes(e.status) && <span className="text-xs text-slate-muted">ระบบเปลี่ยนเป็น “กำลังจัด” และ “จบแล้ว” ตามเวลาให้อัตโนมัติ</span>}
      </div>

      <nav aria-label="ส่วนของกิจกรรม" className="mb-5 flex flex-wrap gap-1 rounded-xl bg-white p-1">
        {tabs.map(([k, l]) => <Link key={k} href={`${base}?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`rounded-lg px-4 py-2 text-sm ${tab === k ? "bg-navy font-semibold text-white" : "text-slate-muted"}`}>{l}</Link>)}
      </nav>

      {tab === "details" && (
        <div className="flex flex-col gap-4">
          <section aria-labelledby="share-h" className="grid gap-4 rounded-2xl border border-line-light bg-white p-4 sm:grid-cols-[1fr_280px]">
            <div>
              <h2 id="share-h" className="font-semibold">แชร์กิจกรรม</h2>
              <p className="mt-1 text-sm text-slate-muted">ให้นักวิ่งสแกน QR หรือกดลิงก์เพื่อเปิดหน้าสมัคร พิมพ์ QR ติดหน้างานหรือโพสต์ลงโซเชียลได้</p>
              {!isPublic && <p className="mt-2 text-sm text-warn">ลิงก์จะเปิดได้เมื่อ Admin อนุมัติกิจกรรมแล้ว</p>}
            </div>
            <ShareQr light url={shareUrl} title={e.name} text={`ชวนสมัคร "${e.name}" สมัครฟรีที่ Wing`} svg={shareSvg} fileName={`event-${e.code}`} />
          </section>
          <BannerUpload eventId={id} url={e.banner_url} />
          {editable ? (
            <EventForm action={updateEvent} orgId={orgId} categories={cats} isNew={false} locked={e.status !== "draft"}
              v={{ id, name: e.name, code: e.code, description: e.description, rules: e.rules, category_id: e.category_id, event_type: e.event_type, competition_type: e.competition_type,
                start_at: isoToBangkokLocal(e.start_at), end_at: isoToBangkokLocal(e.end_at), reg_start_at: isoToBangkokLocal(e.reg_start_at), reg_end_at: isoToBangkokLocal(e.reg_end_at),
                location_name: e.location_name, lat: loc?.lat ?? null, lng: loc?.lng ?? null, max_participants: e.max_participants }} />
          ) : <Alert dark={false} tone="info">กิจกรรมจบแล้ว แก้ไขรายละเอียดไม่ได้</Alert>}
        </div>
      )}

      {tab === "distances" && (
        <div className="flex flex-col gap-4">
          <div className="overflow-x-auto rounded-2xl border border-line-light bg-white">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-slate-muted"><tr><th className="px-5 py-3 font-medium">ระยะ</th><th className="px-3 py-3 font-medium">ผู้สมัคร</th><th className="px-3 py-3 font-medium">เส้นทาง</th><th className="px-5 py-3" /></tr></thead>
              <tbody>
                {dists.map((d) => (
                  <tr key={d.distance_id} className="border-t border-[#eef1f6]">
                    <td className="px-5 py-3 font-medium">{d.label} <span className="text-xs text-slate-muted">({km(d.distance_m, 2)} กม.)</span></td>
                    <td className="px-3 py-3">{d.registered}{d.max_participants ? ` / ${d.max_participants}` : ""}</td>
                    <td className="px-3 py-3">{routeOf.has(d.distance_id) ? <span className="text-ok">มีแล้ว · Checkpoint {routeOf.get(d.distance_id)} จุด</span> : <span className="text-slate-muted">ไม่มี (ไม่บังคับ)</span>}</td>
                    <td className="px-5 py-3 text-right">
                      <Link href={`${base}/route/${d.distance_id}`} className="mr-3 text-royal">{routeOf.has(d.distance_id) ? "แก้เส้นทาง" : "วาดเส้นทาง"}</Link>
                      {Number(d.registered) === 0 && (
                        <form action={removeDistance} className="inline"><input type="hidden" name="id" value={d.distance_id} /><input type="hidden" name="event_id" value={id} /><input type="hidden" name="back" value={`${base}?tab=distances`} /><ConfirmButton message={`ลบระยะ ${d.label}?`} className="text-bad">ลบ</ConfirmButton></form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editable && (
            <form action={addDistance} className="flex flex-wrap items-end gap-3 rounded-2xl border border-line-light bg-white p-4">
              <input type="hidden" name="event_id" value={id} /><input type="hidden" name="back" value={`${base}?tab=distances`} />
              <label className="flex flex-col gap-1 text-sm">ระยะ (กม.)<input name="km" type="number" step="0.001" min="0.1" required className="h-10 w-28 rounded-lg border border-[#cbd3e1] px-2.5" /></label>
              <label className="flex flex-col gap-1 text-sm">ชื่อที่แสดง<input name="label" placeholder="เช่น ฮาล์ฟ 21.1 กม." className="h-10 w-44 rounded-lg border border-[#cbd3e1] px-2.5" /></label>
              <label className="flex flex-col gap-1 text-sm">รับสูงสุด<input name="max" type="number" min="1" placeholder="ไม่จำกัด" className="h-10 w-28 rounded-lg border border-[#cbd3e1] px-2.5" /></label>
              {e.competition_type === "race" && <label className="flex flex-col gap-1 text-sm">ตัดเวลา (นาที)<input name="cutoff_min" type="number" min="1" className="h-10 w-28 rounded-lg border border-[#cbd3e1] px-2.5" /></label>}
              <button className="h-10 rounded-lg bg-royal px-4 text-sm font-semibold text-white">+ เพิ่มระยะ</button>
            </form>
          )}
        </div>
      )}

      {tab === "participants" && <Participants eventId={id} q={sp.q} />}
      {tab === "results" && <Results eventId={id} base={base} />}
    </>
  );
}

async function Participants({ eventId, q }: { eventId: string; q?: string }) {
  const [ev, regs] = await Promise.all([getEvent(eventId), eventRegistrations(eventId)]);
  const term = (q ?? "").trim().toLowerCase();
  const rows = regs
    .filter((r) => !term || r.reg_no.toLowerCase().includes(term) || (r.profile?.display_name ?? "").toLowerCase().includes(term))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const label = (id: string) => ev?.distances.find((d) => d.id === id)?.label ?? "";
  return (
    <section className="rounded-2xl border border-line-light bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-light px-5 py-4">
        <form className="flex gap-2"><input type="hidden" name="tab" value="participants" /><label htmlFor="pq" className="sr-only">ค้นหาผู้สมัคร</label><input id="pq" name="q" defaultValue={q} placeholder="ค้นหาชื่อหรือเลขสมัคร" className="h-10 w-56 rounded-lg border border-[#cbd3e1] px-3 text-sm" /><button className="h-10 rounded-lg border border-[#cbd3e1] px-3 text-sm">ค้นหา</button></form>
        <a href={`/api/org/export/${eventId}`} className="h-10 rounded-lg border border-[#cbd3e1] px-4 py-2 text-sm">Export CSV</a>
      </div>
      {rows.length === 0 ? <div className="p-6"><Empty dark={false} title="ยังไม่มีผู้สมัคร" /></div> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-slate-muted"><tr><th className="px-5 py-2.5 font-medium">เลขสมัคร</th><th className="px-3 py-2.5 font-medium">ชื่อ</th><th className="px-3 py-2.5 font-medium">ระยะ</th><th className="px-3 py-2.5 font-medium">สมัครเมื่อ</th><th className="px-5 py-2.5 font-medium">สถานะ</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const res = r.result;
                return (
                  <tr key={r.id} className={`border-t border-[#eef1f6] ${r.status === "cancelled" ? "text-slate-muted line-through" : ""}`}>
                    <td className="px-5 py-2.5 font-medium">{r.reg_no}</td>
                    <td className="px-3 py-2.5">{r.profile?.display_name ?? "-"}{r.bib_name ? ` (${r.bib_name})` : ""}</td>
                    <td className="px-3 py-2.5">{label(r.distance_id)}</td>
                    <td className="px-3 py-2.5">{thDate(r.created_at)}</td>
                    <td className="px-5 py-2.5">{r.status === "cancelled" ? "ยกเลิก" : res ? `${RESULT_STATUS_TH[res.status]} · ${km(res.distance_m, 1)} กม.${res.completed ? " · ครบ" : ""}` : "ยังไม่ได้วิ่ง"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="px-5 py-3 text-xs text-slate-muted">{rows.length} รายการ · ข้อมูลส่วนตัวใช้เพื่อจัดงานนี้เท่านั้น</p>
    </section>
  );
}

async function Results({ eventId, base }: { eventId: string; base: string }) {
  const order = { pending: 0, rejected: 1, verified: 2 } as Record<string, number>;
  const raw = (await eventResults(eventId)).sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || (a.elapsed_seconds ?? 1e9) - (b.elapsed_seconds ?? 1e9));
  const rows = await resultRows(raw);
  const names = await resultNames(rows);
  return (
    <section className="rounded-2xl border border-line-light bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-light px-5 py-4">
        <div><h2 className="font-semibold">ผลการแข่งขัน</h2><p className="text-[13px] text-slate-muted">ผลปกติผ่านอัตโนมัติ ผลที่ติดธงต้องตัดสินเอง · Reject ต้องใส่เหตุผล</p></div>
        <Link href={`/events/${eventId}/leaderboard`} className="text-sm text-royal">ดู Leaderboard</Link>
      </div>
      {rows.length === 0 ? <div className="p-6"><Empty dark={false} title="ยังไม่มีผล">ผลจะขึ้นเมื่อนักวิ่งจบการวิ่ง</Empty></div> : <ResultsTable rows={rows} names={names} back={`${base}?tab=results`} />}
      <p className="px-5 py-3 text-xs text-slate-muted">{rows.length} ผล · ระยะ/เวลาคำนวณจากจุด GPS ที่ผ่านการตรวจบน Server</p>
    </section>
  );
}
