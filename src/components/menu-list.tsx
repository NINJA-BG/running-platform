import Link from "next/link";
import type { ReactNode } from "react";

// Grouped settings-style lists: a small grey heading over a card of rows (icon, label, value, arrow).
export function MenuGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {title && <h2 className="px-1 text-[13px] text-muted">{title}</h2>}
      <ul className="overflow-hidden rounded-2xl border border-line bg-card">{children}</ul>
    </section>
  );
}

const arrow = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

export function MenuRow({ href, icon, label, value, tone, external, download }: { href: string; icon: ReactNode; label: string; value?: ReactNode; tone?: "bad" | "lime"; external?: boolean; download?: boolean }) {
  const cls = `flex min-h-14 items-center gap-3.5 px-4 ${tone === "bad" ? "text-[#ff8a8a]" : ""}`;
  const inner = (
    <>
      <span className={`shrink-0 ${tone === "lime" ? "text-lime" : tone === "bad" ? "" : "text-soft"}`}>{icon}</span>
      <span className="min-w-0 flex-1 truncate text-[15px]">{label}</span>
      {value !== undefined && <span className="shrink-0 text-[13px] text-muted">{value}</span>}
      <span className="shrink-0 text-muted">{arrow}</span>
    </>
  );
  return (
    <li className="border-b border-line last:border-b-0">
      {external || download ? <a href={href} className={cls} {...(download ? { download: true } : { target: "_blank", rel: "noopener" })}>{inner}</a> : <Link href={href} className={cls}>{inner}</Link>}
    </li>
  );
}
