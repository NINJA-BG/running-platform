import Link from "next/link";

export function PageHead({ title, back, right, sub }: { title: string; back?: string; right?: React.ReactNode; sub?: string }) {
  return (
    <header className="flex items-center gap-3 px-5 pb-2 pt-6">
      {back && (
        <Link href={back} aria-label="ย้อนกลับ" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-card">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </Link>
      )}
      <div className="min-w-0 flex-1">
        {sub && <p className="text-xs text-muted">{sub}</p>}
        <h1 className="truncate font-display text-2xl font-semibold">{title}</h1>
      </div>
      {right}
    </header>
  );
}
