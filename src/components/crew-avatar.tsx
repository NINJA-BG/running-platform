// Crew picture, or its initials on a lime tile.
export function CrewAvatar({ name, url, size = 48 }: { name: string; url: string | null; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-2xl object-cover" style={{ width: size, height: size }} />;
  return <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(140deg,#d9ff5c,#9fd61a)] font-display font-bold text-ink" style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials || "W"}</span>;
}
