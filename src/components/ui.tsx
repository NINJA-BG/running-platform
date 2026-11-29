import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Tone = "lime" | "blue" | "outline-dark" | "outline-light" | "ghost-dark" | "ghost-light" | "danger" | "danger-outline";

const tones: Record<Tone, string> = {
  lime: "bg-lime text-ink font-semibold hover:brightness-105 disabled:bg-line disabled:text-muted",
  blue: "bg-royal text-white font-semibold hover:bg-[#1f45c0] disabled:bg-[#a7b4cf]",
  "outline-dark": "border border-line-2 text-paper hover:border-lime",
  "outline-light": "border border-[#cbd3e1] bg-white text-slate-ink hover:border-royal",
  "ghost-dark": "text-soft hover:text-paper",
  "ghost-light": "text-[#334155] hover:text-slate-ink",
  danger: "bg-bad text-white font-semibold hover:bg-[#b91c1c]",
  "danger-outline": "border border-[#fca5a5] text-[#b91c1c] bg-white hover:bg-[#fef2f2]",
};

const base =
  "inline-flex items-center justify-center gap-2 rounded-full px-5 min-h-11 text-[15px] transition disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-electric";

export function Button({ tone = "lime", className = "", ...props }: ComponentProps<"button"> & { tone?: Tone }) {
  return <button className={`${base} ${tones[tone]} ${className}`} {...props} />;
}

export function LinkButton({ tone = "lime", className = "", ...props }: ComponentProps<typeof Link> & { tone?: Tone }) {
  return <Link className={`${base} ${tones[tone]} ${className}`} {...props} />;
}

export function Card({ dark = true, className = "", children }: { dark?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-2xl border p-4 ${dark ? "border-line bg-card" : "border-line-light bg-white"} ${className}`}>{children}</div>
  );
}

export function Stat({ label, value, unit, note, dark = true }: { label: string; value: ReactNode; unit?: string; note?: string; dark?: boolean }) {
  return (
    <Card dark={dark} className="flex flex-col gap-1">
      <span className={`text-[13px] ${dark ? "text-muted" : "text-slate-muted"}`}>{label}</span>
      <span className={`font-display text-3xl font-semibold tabular leading-tight ${dark ? "" : "text-navy"}`}>
        {value}
        {unit && <span className={`ml-1 text-sm font-normal ${dark ? "text-muted" : "text-slate-muted"}`}>{unit}</span>}
      </span>
      {note && <span className={`text-xs ${dark ? "text-muted" : "text-slate-muted"}`}>{note}</span>}
    </Card>
  );
}

export function Field({ label, hint, error, dark = true, children }: { label: string; hint?: string; error?: string; dark?: boolean; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
      {label}
      {children}
      {hint && !error && <span className={`text-xs font-normal ${dark ? "text-muted" : "text-slate-muted"}`}>{hint}</span>}
      {error && <span className={`text-[13px] font-normal ${dark ? "text-bad-dark" : "text-bad"}`}>{error}</span>}
    </label>
  );
}

export const inputDark =
  "min-h-12 w-full rounded-xl border border-line-2 bg-card px-3.5 text-[15px] text-paper placeholder:text-[#7a827e] focus:border-lime focus:outline-none";
export const inputLight =
  "min-h-11 w-full rounded-lg border border-[#cbd3e1] bg-white px-3 text-[15px] text-slate-ink placeholder:text-[#94a3b8] focus:border-royal focus:outline-none";

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "ok" | "warn" | "bad" | "info" | "lime" }) {
  const map = {
    neutral: "bg-[#e2e8f0] text-[#334155]",
    ok: "bg-[#dcfce7] text-[#166534]",
    warn: "bg-[#fff4e5] text-[#9a4a00]",
    bad: "bg-[#fee2e2] text-[#991b1b]",
    info: "bg-[#e6eeff] text-[#1e3a8a]",
    lime: "bg-lime text-ink",
  } as const;
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${map[tone]}`}>{children}</span>;
}

export function Alert({ tone = "warn", dark = true, children }: { tone?: "warn" | "bad" | "ok" | "info"; dark?: boolean; children: ReactNode }) {
  const darkMap = {
    warn: "border-warn-dark bg-[#2a1e0b] text-[#ffd3a3]",
    bad: "border-bad-dark bg-[#2a1212] text-[#ffc2c2]",
    ok: "border-lime bg-lime-soft text-paper",
    info: "border-line-2 bg-card text-soft",
  };
  const lightMap = {
    warn: "border-[#fcd34d] bg-[#fffbeb] text-[#78350f]",
    bad: "border-[#fca5a5] bg-[#fef2f2] text-[#991b1b]",
    ok: "border-[#86efac] bg-[#f0fdf4] text-[#166534]",
    info: "border-[#bfdbfe] bg-[#eff6ff] text-[#1e3a8a]",
  };
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={`rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed ${(dark ? darkMap : lightMap)[tone]}`}>
      {children}
    </div>
  );
}

export function Empty({ title, children, dark = true }: { title: string; children?: ReactNode; dark?: boolean }) {
  return (
    <div className={`rounded-2xl border border-dashed px-5 py-10 text-center ${dark ? "border-line-2 text-muted" : "border-[#cbd3e1] text-slate-muted"}`}>
      <p className={`font-semibold ${dark ? "text-paper" : "text-slate-ink"}`}>{title}</p>
      {children && <div className="mt-2 text-sm">{children}</div>}
    </div>
  );
}

export function Avatar({ url, name, size = 40 }: { url?: string | null; name: string; size?: number }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-line font-semibold text-paper"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {name.trim().charAt(0) || "?"}
    </span>
  );
}
