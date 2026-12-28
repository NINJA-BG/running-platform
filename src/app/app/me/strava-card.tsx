"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { friendlyError } from "@/lib/errors";

const MSG: Record<string, [string, "ok" | "bad"]> = {
  connected: ["เชื่อม Strava แล้ว กำลังดึงการวิ่ง 14 วันล่าสุด", "ok"],
  denied: ["ยกเลิกการเชื่อม Strava", "bad"],
  expired: ["หมดเวลาเชื่อมต่อ ลองกดเชื่อมใหม่", "bad"],
  scope: ["ต้องติ๊กอนุญาตให้อ่านกิจกรรมตอนเชื่อม Strava", "bad"],
  taken: ["บัญชี Strava นี้เชื่อมกับผู้ใช้คนอื่นอยู่แล้ว", "bad"],
  failed: ["เชื่อม Strava ไม่สำเร็จ ลองใหม่อีกครั้ง", "bad"],
  not_configured: ["ระบบยังไม่ได้ตั้งค่า Strava", "bad"],
};

export function StravaCard({ configured, link, status, limited = false }: { configured: boolean; link: { name: string | null; lastSync: string | null } | null; status: string | null; limited?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<null | "sync" | "off">(null);
  const [msg, setMsg] = useState<[string, "ok" | "bad"] | null>(status ? MSG[status] ?? null : null);

  async function call(path: string, kind: "sync" | "off") {
    setBusy(kind);
    setMsg(null);
    const res = await fetch(path, { method: "POST" });
    const j = (await res.json().catch(() => ({}))) as { error?: string; imported?: number; checked?: number };
    setBusy(null);
    if (!res.ok || j.error) { setMsg([friendlyError(j.error ?? "STRAVA_ERROR"), "bad"]); return; }
    if (kind === "sync") setMsg([j.imported ? `ดึงการวิ่งใหม่ ${j.imported} รายการ` : "ไม่มีการวิ่งใหม่", "ok"]);
    router.refresh();
  }

  return (
    <section id="strava" aria-labelledby="strava-h" className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="strava-h" className="font-semibold">นาฬิกา / Strava</h2>
          <p className="text-xs leading-relaxed text-muted">
            {link ? `เชื่อมกับ ${link.name ?? "บัญชี Strava"} แล้ว${link.lastSync ? ` · ซิงก์ล่าสุด ${new Date(link.lastSync).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}`
              : "วิ่งด้วย Garmin, Apple Watch, Coros, Polar, Huawei หรือนาฬิกาที่ส่งเข้า Strava ได้ ผลจะเข้ามาที่ Wing เอง"}
          </p>
        </div>
      </div>
      {msg && <p role="status" className={`rounded-xl px-3 py-2 text-[13px] ${msg[1] === "ok" ? "bg-lime-soft text-lime" : "bg-[#2a1212] text-[#ffc2c2]"}`}>{msg[0]}</p>}
      {!configured ? (
        <p className="text-xs text-muted">ผู้ดูแลระบบยังไม่ได้เปิดการเชื่อม Strava</p>
      ) : link ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy !== null} onClick={() => call("/api/strava/sync", "sync")} className="min-h-11 rounded-full bg-[#fc5200] text-sm font-semibold text-white disabled:opacity-60">{busy === "sync" ? "กำลังซิงก์…" : "ซิงก์ตอนนี้"}</button>
          <button type="button" disabled={busy !== null} onClick={() => { if (confirm("เลิกเชื่อม Strava? การวิ่งที่ดึงมาแล้วยังอยู่")) call("/api/strava/disconnect", "off"); }} className="min-h-11 rounded-full border border-line-2 text-sm disabled:opacity-60">{busy === "off" ? "กำลังเลิกเชื่อม…" : "เลิกเชื่อม"}</button>
        </div>
      ) : (
        <>
        {limited && (
          <div role="note" className="flex flex-col gap-1.5 rounded-xl border border-[#f5a524]/50 bg-[#2a2110] px-3 py-2.5 text-[13px] leading-relaxed">
            <p className="font-semibold text-[#f5c46a]">ตอนนี้ Strava ยังให้ Wing เชื่อมได้จำนวนจำกัด</p>
            <p className="text-soft">ถ้ากดเชื่อมแล้วเจอ “Error 403: Limit of connected athletes exceeded” แปลว่าโควตาเต็ม เรากำลังขอ Strava เพิ่มให้ ระหว่างนี้บันทึกด้วย GPS ใน Wing หรือ <Link href="/app/runs/import" className="font-semibold text-lime underline">นำเข้าไฟล์ .fit .gpx .tcx</Link> จากนาฬิกาได้เลย</p>
          </div>
        )}
        <a href="/api/strava/connect" className="flex min-h-12 items-center justify-center rounded-full bg-[#fc5200] text-[15px] font-semibold text-white">เชื่อมกับ Strava</a>
        </>
      )}
      <p className="text-[11px] leading-relaxed text-muted">
        ดึงเฉพาะ วิ่ง / วิ่งเทรล / เดิน / เดินป่า ที่มี GPS · ถ้าเวลาวิ่งตรงกับงานที่สมัครไว้ ผลจะนับเข้างานนั้นและรอผู้จัดตรวจ · ไม่มีไฟล์ในมือก็นำเข้าเองได้ที่ <Link href="/app/runs/import" className="text-lime">นำเข้าจากนาฬิกา</Link>
      </p>
    </section>
  );
}
