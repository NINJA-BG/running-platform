import Link from "next/link";

export default function NotFound() {
  return (
    <main className="theme-runner flex min-h-dvh items-center justify-center p-6 text-center">
      <div className="flex max-w-sm flex-col items-center gap-3">
        <p className="font-display text-6xl font-extrabold italic text-lime">404</p>
        <h1 className="text-xl font-semibold">ไม่พบหน้านี้</h1>
        <p className="text-soft">ลิงก์อาจไม่ถูกต้อง หรือคุณไม่มีสิทธิ์ดูหน้านี้</p>
        <Link href="/" className="rounded-full bg-lime px-5 py-3 font-semibold text-ink">กลับหน้าแรก</Link>
      </div>
    </main>
  );
}
