"use client";
import { useState } from "react";

export function ShareProfile({ username }: { username: string | null }) {
  const [done, setDone] = useState(false);
  if (!username) return null;
  return (
    <button
      type="button"
      aria-label="แชร์ลิงก์โปรไฟล์ของฉัน"
      onClick={async () => {
        const url = `${location.origin}/u/${username}`;
        if (navigator.share) await navigator.share({ title: "ติดตามการวิ่งของฉัน", url }).catch(() => {});
        else await navigator.clipboard?.writeText(url).catch(() => {});
        setDone(true);
      }}
      className="h-11 rounded-full bg-card px-4 text-[13px]"
    >
      {done ? "คัดลอกแล้ว" : "แชร์โปรไฟล์"}
    </button>
  );
}
