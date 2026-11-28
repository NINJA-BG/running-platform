import Link from "next/link";

export type NavItem = { href: string; label: string; badge?: number; current?: boolean };

export function StaffShell({ title, subtitle, initial, nav, children, footer }: { title: string; subtitle: string; initial: string; nav: NavItem[]; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="theme-staff flex min-h-app flex-wrap">
      <aside className="flex w-full flex-col gap-5 bg-navy px-4 py-5 text-[#e6ecfa] md:min-h-app md:w-60">
        <div className="flex items-center gap-2.5 px-2">
          <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-lg bg-electric font-display font-bold text-white">{initial}</span>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-white">{title}</p><p className="text-xs text-[#a9b7d6]">{subtitle}</p></div>
          {/* Phones: the sidebar footer is hidden, so keep a way back to the runner app here. */}
          <Link href="/app" className="flex min-h-10 shrink-0 items-center rounded-full bg-navy-2 px-3.5 text-sm font-semibold text-white md:hidden">← หน้าใช้งาน</Link>
        </div>
        <nav aria-label="เมนู" className="flex gap-1 overflow-x-auto md:flex-col">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={n.current ? "page" : undefined}
              className={`flex shrink-0 items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm ${n.current ? "bg-navy-2 font-semibold text-white" : "text-[#c9d4ee] hover:text-white"}`}>
              <span>{n.label}</span>
              {n.badge ? <span className="rounded-full bg-[#f59e0b] px-2 text-xs font-semibold text-[#1f1300]">{n.badge}</span> : null}
            </Link>
          ))}
        </nav>
        <div className="mt-auto hidden flex-col gap-1 border-t border-navy-2 pt-4 text-sm md:flex">
          {footer}
          <Link href="/app" className="rounded-lg px-3 py-2 text-[#c9d4ee] hover:text-white">← กลับหน้าใช้งาน</Link>
        </div>
      </aside>
      <main className="min-w-0 flex-[999_1_560px] px-5 py-7 md:px-8">{children}</main>
    </div>
  );
}

export function StaffHead({ title, sub, actions }: { title: string; sub?: string; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="font-display text-3xl font-semibold text-navy">{title}</h1>{sub && <p className="mt-1 text-sm text-slate-muted">{sub}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2.5">{actions}</div>}
    </header>
  );
}
