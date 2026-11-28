"use client";
import { useEffect, useRef, useState } from "react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Device = "ios" | "android" | "desktop";
type Browser = "safari" | "ios-other" | "in-app" | "chrome" | "other";

function detect(): { device: Device; browser: Browser; standalone: boolean; iosVersion: number | null } {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const inApp = /Line\/|FBAN|FBAV|FB_IAB|Instagram|Messenger|TikTok|Twitter|MicroMessenger/i.test(ua);
  const iosOther = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  const v = ua.match(/OS (\d+)_(\d+)/);
  return {
    device: ios ? "ios" : android ? "android" : "desktop",
    browser: inApp ? "in-app" : ios ? (iosOther ? "ios-other" : "safari") : /Chrome/.test(ua) ? "chrome" : "other",
    standalone: window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone),
    iosVersion: v ? Number(v[1]) + Number(v[2]) / 10 : null,
  };
}

// iOS share icon (square with an up arrow), drawn so people recognise the button.
function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2f80ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="inline-block align-[-5px]">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
    </svg>
  );
}
function AddIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="inline-block align-[-5px]">
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8v8M8 12h8" strokeLinecap="round" />
    </svg>
  );
}

type Step = { title: React.ReactNode; detail: React.ReactNode };

function iosSteps(browser: Browser): Step[] {
  const open: Step =
    browser === "in-app"
      ? { title: "เปิดหน้านี้ใน Safari ก่อน", detail: <>แอปแชทเพิ่มลงหน้าจอโฮมไม่ได้ กดเมนู <b>⋯</b> หรือ <b>แชร์</b> มุมจอ แล้วเลือก <b>“เปิดใน Safari”</b> (หรือคัดลอกลิงก์ไปวางใน Safari)</> }
      : browser === "ios-other"
        ? { title: "ใช้ Safari จะง่ายที่สุด", detail: "Chrome บน iPhone ก็ทำได้ (iOS 16.4 ขึ้นไป) ผ่านปุ่มแชร์มุมขวาบน แต่ใน Safari ขั้นตอนตรงตามนี้" }
        : { title: "ใช้ Safari อยู่แล้ว ทำต่อได้เลย", detail: "ไม่ต้องโหลดอะไรจาก App Store" };
  return [
    open,
    { title: <>กดปุ่มแชร์ <ShareIcon /></>, detail: "อยู่แถบด้านล่างของ Safari (บางรุ่นอยู่ข้างแถบที่อยู่เว็บ ให้กด ⋯ ก่อน)" },
    { title: <>เลือก “เพิ่มไปยังหน้าจอโฮม” <AddIcon /></>, detail: "ถ้ายังไม่เห็น ให้เลื่อนรายการในเมนูลงไปอีกนิด" },
    { title: "เปิด “เป็นเว็บแอป” แล้วกด “เพิ่ม”", detail: "ชื่อใต้ไอคอนจะเป็น Wing (iOS รุ่นเก่ากด “เพิ่ม” ได้เลย)" },
    { title: "เปิดแอปจากไอคอน Wing บนหน้าจอโฮม", detail: "จากนั้นเข้าเมนู การแจ้งเตือน › เปิดการแจ้งเตือน เพื่อให้แจ้งเตือนเด้งได้" },
  ];
}

const ANDROID_STEPS: Step[] = [
  { title: "เปิดหน้านี้ใน Chrome", detail: "ถ้าเปิดจาก LINE หรือ Facebook ให้กด ⋮ แล้วเลือก “เปิดใน Chrome”" },
  { title: "กดเมนู ⋮ มุมขวาบน", detail: "หรือกด “ติดตั้ง” ถ้ามีแถบขึ้นมาด้านล่างจอ" },
  { title: "เลือก “ติดตั้งแอป” หรือ “เพิ่มลงในหน้าจอหลัก”", detail: "แล้วกด “ติดตั้ง” อีกครั้ง" },
  { title: "เปิดแอปจากไอคอน Wing", detail: "แจ้งเตือนเด้งและการสั่นจะใช้ได้เต็มที่" },
];

export function InstallSheet({ compact = false }: { compact?: boolean }) {
  const [info, setInfo] = useState<ReturnType<typeof detect> | null>(null);
  const [tab, setTab] = useState<"ios" | "android">("ios");
  const [prompt, setPrompt] = useState<BIPEvent | null>(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const d = detect();
      setInfo(d);
      setTab(d.device === "android" ? "android" : "ios");
    });
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BIPEvent);
    };
    const onInstalled = () => setDone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  if (!info || info.standalone) return null;

  async function install() {
    // Android Chrome: the browser's own install prompt. iPhone has none, so show the steps.
    if (prompt) {
      await prompt.prompt();
      const choice = await prompt.userChoice.catch(() => ({ outcome: "dismissed" }));
      setPrompt(null);
      if (choice.outcome === "accepted") setDone(true);
      else setOpen(true);
      return;
    }
    setOpen(true);
  }

  const steps = tab === "ios" ? iosSteps(info.device === "ios" ? info.browser : "safari") : ANDROID_STEPS;
  const oldIos = info.device === "ios" && info.iosVersion !== null && info.iosVersion < 16.4;

  return (
    <>
      <section aria-label="ติดตั้งแอป" className={`flex flex-col gap-3 rounded-2xl border border-lime/60 bg-lime-soft ${compact ? "p-3" : "p-4"}`}>
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="" width={48} height={48} className="size-12 shrink-0 rounded-[13px]" />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold">{done ? "ติดตั้ง Wing แล้ว" : "ติดตั้ง Wing บนหน้าจอโฮม"}</p>
            <p className="text-xs leading-relaxed text-soft">
              {done ? "เปิดจากไอคอน Wing บนหน้าจอโฮมได้เลย" : "ใช้เหมือนแอป เปิดเต็มจอ รับแจ้งเตือนเด้งได้ ไม่ต้องโหลดจาก Store"}
            </p>
          </div>
        </div>
        {!done && (
          <button type="button" onClick={install} className="min-h-12 rounded-full bg-lime font-semibold text-ink">
            {prompt ? "ติดตั้งแอป" : info.device === "ios" ? "ดูวิธีติดตั้งบน iPhone" : "ดูวิธีติดตั้ง"}
          </button>
        )}
      </section>

      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        aria-labelledby="install-title"
        className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/70 sm:m-auto sm:max-w-md"
      >
        <div className="theme-runner flex max-h-[88dvh] flex-col gap-4 overflow-y-auto rounded-t-3xl border border-line bg-ink-2 p-5 pb-8 text-paper sm:rounded-3xl">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-line-2 sm:hidden" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="install-title" className="font-display text-xl font-semibold">ติดตั้ง Wing บนหน้าจอโฮม</h2>
              <p className="text-xs text-muted">ทำครั้งเดียว ใช้เวลาไม่ถึง 1 นาที</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="ปิด" className="size-10 shrink-0 rounded-full bg-card text-xl">×</button>
          </div>

          <div role="tablist" aria-label="เครื่องของคุณ" className="grid grid-cols-2 gap-1 rounded-xl bg-card p-1">
            {(["ios", "android"] as const).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)}
                className={`h-10 rounded-lg text-sm ${tab === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>
                {k === "ios" ? "iPhone / iPad" : "Android"}
              </button>
            ))}
          </div>

          {tab === "ios" && oldIos && (
            <p role="status" className="rounded-xl border border-[#ff9f43]/60 bg-[#ff9f43]/10 p-3 text-xs leading-relaxed">
              เครื่องนี้เป็น iOS {info.iosVersion} ติดตั้งบนหน้าจอโฮมได้ แต่แจ้งเตือนเด้งต้องอัปเดตเป็น iOS 16.4 ขึ้นไป (ตั้งค่า › ทั่วไป › รายการอัปเดตซอฟต์แวร์)
            </p>
          )}

          <ol className="flex flex-col gap-2.5">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3 rounded-2xl border border-line bg-card px-3.5 py-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-lime font-display font-bold text-ink">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-snug">{s.title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">{s.detail}</span>
                </span>
              </li>
            ))}
          </ol>

          {tab === "ios" && (
            <div aria-hidden="true" className="flex items-end justify-center gap-4 rounded-2xl bg-card px-4 pb-3 pt-4">
              <div className="flex flex-col items-center gap-1">
                <span className="flex size-11 items-center justify-center rounded-xl bg-[#1c1c1e]"><ShareIcon /></span>
                <span className="text-[11px] text-muted">ปุ่มแชร์</span>
              </div>
              <span className="pb-6 text-muted">→</span>
              <div className="flex flex-col items-center gap-1">
                <span className="flex h-11 items-center gap-2 rounded-xl bg-[#1c1c1e] px-3 text-[13px]">เพิ่มไปยังหน้าจอโฮม <AddIcon /></span>
                <span className="text-[11px] text-muted">ในเมนูแชร์</span>
              </div>
              <span className="pb-6 text-muted">→</span>
              <div className="flex flex-col items-center gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icons/icon-192.png" alt="" width={44} height={44} className="size-11 rounded-[11px]" />
                <span className="text-[11px] text-muted">Wing</span>
              </div>
            </div>
          )}

          <p className="text-xs leading-relaxed text-muted">
            {tab === "ios"
              ? "บน iPhone แจ้งเตือนเด้งจะใช้ได้เมื่อเปิดจากไอคอนบนหน้าจอโฮมเท่านั้น และการสั่นเป็นไปตามการตั้งค่าเสียงของเครื่อง"
              : "Android รับแจ้งเตือนเด้งพร้อมสั่นได้ทั้งตอนเปิดในเบราว์เซอร์และจากไอคอน"}
          </p>
          <button type="button" onClick={() => setOpen(false)} className="min-h-12 rounded-full border border-line-2 font-semibold">เข้าใจแล้ว</button>
        </div>
      </dialog>
    </>
  );
}
