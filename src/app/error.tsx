"use client";
import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="theme-runner flex min-h-app items-center justify-center p-6 text-center">
      <div className="flex max-w-sm flex-col items-center gap-3">
        <h1 className="text-xl font-semibold">เกิดข้อผิดพลาด</h1>
        <p className="text-soft">ระบบโหลดหน้านี้ไม่สำเร็จ ลองใหม่อีกครั้ง ถ้ายังไม่ได้ ตรวจที่หน้า <a href="/setup" className="text-lime underline">สถานะการตั้งค่า</a></p>
        {error.digest && <p className="text-xs text-muted">รหัสอ้างอิง {error.digest}</p>}
        <button onClick={reset} className="rounded-full bg-lime px-5 py-3 font-semibold text-ink">ลองใหม่</button>
      </div>
    </main>
  );
}
