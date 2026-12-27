"use client";
import { useRouter } from "next/navigation";

// Goes back to the previous page; with no history (opened from a link) it goes to the app home.
export function BackButton({ fallback = "/app", className = "" }: { fallback?: string; className?: string }) {
  const router = useRouter();
  return (
    <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))} className={className}>
      <span aria-hidden="true">‹ </span>กลับ
    </button>
  );
}
