import Link from "next/link";
import { WingLogo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-runner min-h-app">
      <div className="mx-auto flex min-h-app max-w-md flex-col px-5 py-8">
        <Link href="/" aria-label="Wing หน้าแรก"><WingLogo size={24} /></Link>
        <div className="flex flex-1 flex-col justify-center py-8">{children}</div>
      </div>
    </div>
  );
}
