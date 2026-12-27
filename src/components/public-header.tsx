import Link from "next/link";
import { WingLogo } from "@/components/logo";
import { getCurrentUser } from "@/lib/auth";
import { BackButton } from "@/components/back-button";

export async function PublicHeader() {
  const user = await getCurrentUser();
  return (
    <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
      <Link href="/" aria-label="Wing หน้าแรก"><WingLogo size={20} /></Link>
      <nav className="flex items-center gap-4 text-sm">
        <Link href="/events" className="text-soft hover:text-paper">กิจกรรม</Link>
        {user ? (
          <BackButton className="rounded-full bg-lime px-4 py-2 font-semibold text-ink" />
        ) : (
          <Link href="/login" className="rounded-full bg-lime px-4 py-2 font-semibold text-ink">เข้าสู่ระบบ</Link>
        )}
      </nav>
    </header>
  );
}
