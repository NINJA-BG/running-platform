export default function Loading() {
  return (
    <div role="status" aria-label="กำลังโหลด" className="flex flex-col gap-4">
      <div className="h-9 w-56 animate-pulse rounded-lg bg-white" />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-white" />)}</div>
      <div className="h-64 animate-pulse rounded-2xl bg-white" />
    </div>
  );
}
