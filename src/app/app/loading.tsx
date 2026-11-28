export default function Loading() {
  return (
    <div role="status" aria-label="กำลังโหลด" className="mx-auto flex max-w-xl flex-col gap-3 px-5 pt-8">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-card" />
      <div className="h-32 animate-pulse rounded-2xl bg-card" />
      <div className="h-28 animate-pulse rounded-2xl bg-card" />
      <div className="h-20 animate-pulse rounded-2xl bg-card" />
    </div>
  );
}
