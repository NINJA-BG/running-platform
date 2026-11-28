"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const STEPS = {
  ios: [
    ["เปิดเว็บนี้ใน Safari", 'ถ้าเปิดจาก LINE หรือ Facebook ให้กด "เปิดใน Safari" ก่อน'],
    ["กดปุ่มแชร์", "ไอคอนสี่เหลี่ยมมีลูกศรชี้ขึ้น อยู่ด้านล่างจอ"],
    ['เลือก "เพิ่มไปยังหน้าจอโฮม"', 'เลื่อนลงในเมนูถ้ายังไม่เห็น แล้วกด "เพิ่ม"'],
    ["เปิดจากไอคอนบนหน้าจอโฮม", "แจ้งเตือนจะใช้ได้เมื่อเปิดจากไอคอนนี้เท่านั้น"],
  ],
  android: [
    ["เปิดเว็บนี้ใน Chrome", 'ถ้าเปิดจากแอปแชท ให้กด "เปิดใน Chrome"'],
    ["กดเมนู ⋮ มุมขวาบน", 'หรือกด "ติดตั้ง" ถ้ามีแถบขึ้นมาด้านล่าง'],
    ['เลือก "ติดตั้งแอป"', 'บางเครื่องเขียนว่า "เพิ่มลงในหน้าจอหลัก"'],
  ],
} as const;

export function InstallSteps() {
  const [os, setOs] = useState<"ios" | "android">("ios");
  const [prompt, setPrompt] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setOs(/Android/i.test(navigator.userAgent) ? "android" : "ios");
      setInstalled(window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone));
    });
    const h = (e: Event) => { e.preventDefault(); setPrompt(e as BIPEvent); };
    window.addEventListener("beforeinstallprompt", h);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("beforeinstallprompt", h); };
  }, []);
  if (installed) return (
    <div className="flex flex-col gap-3 rounded-2xl border border-lime bg-lime-soft p-4">
      <p className="font-semibold">ติดตั้งเรียบร้อย คุณกำลังใช้งานจากไอคอนบนหน้าจอโฮม</p>
      <Link href="/app/notifications" className="flex min-h-12 items-center justify-center rounded-full bg-lime font-semibold text-ink">เปิดการแจ้งเตือน</Link>
    </div>
  );
  return (
    <div className="flex flex-col gap-3">
      {prompt && <button type="button" onClick={async () => { await prompt.prompt(); setPrompt(null); }} className="min-h-14 rounded-full bg-lime font-display text-lg font-semibold text-ink">ติดตั้งแอปตอนนี้</button>}
      <div role="tablist" aria-label="เครื่องของคุณ" className="grid grid-cols-2 gap-1 rounded-xl bg-card p-1">
        {(["ios", "android"] as const).map((k) => <button key={k} role="tab" aria-selected={os === k} type="button" onClick={() => setOs(k)} className={`h-10 rounded-lg text-sm ${os === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{k === "ios" ? "iPhone" : "Android"}</button>)}
      </div>
      <ol className="flex flex-col gap-2.5">
        {STEPS[os].map(([t, d], i) => (
          <li key={t} className="flex items-center gap-3 rounded-2xl border border-line bg-card px-3.5 py-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-lime font-display font-bold text-ink">{i + 1}</span>
            <span><span className="block text-sm font-semibold">{t}</span><span className="text-xs text-muted">{d}</span></span>
          </li>
        ))}
      </ol>
      <p className="text-xs leading-relaxed text-muted">{os === "ios" ? "iPhone สั่นจากแอปเว็บไม่ได้ ระหว่างวิ่งจะแจ้งทุก 1 กม. บนจออย่างเดียว ส่วนแจ้งเตือนเด้งจะสั่นตามการตั้งค่าเสียงของเครื่อง" : "Android สั่นได้ทั้งแจ้งเตือนเด้งและระหว่างวิ่ง"}</p>
    </div>
  );
}
