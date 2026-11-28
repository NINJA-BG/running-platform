"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

export function InstallBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem("install-banner-dismissed") === "1";
    } catch {}
    const id = requestAnimationFrame(() => setShow(!standalone && !dismissed));
    return () => cancelAnimationFrame(id);
  }, []);
  if (!show) return null;
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-lime bg-lime-soft py-2.5 pl-3.5 pr-1.5">
      <Link href="/app/install" className="flex flex-1 flex-col">
        <span className="text-sm font-semibold">ติดตั้งแอปบนหน้าจอโฮม</span>
        <span className="text-xs text-soft">เพื่อรับแจ้งเตือนเด้งเมื่อเพื่อนชวนวิ่ง</span>
      </Link>
      <button
        type="button"
        aria-label="ปิดคำแนะนำ"
        onClick={() => {
          try {
            localStorage.setItem("install-banner-dismissed", "1");
          } catch {}
          setShow(false);
        }}
        className="size-10 rounded-full text-xl text-soft"
      >
        ×
      </button>
    </div>
  );
}
