const TZ = "Asia/Bangkok";

export function km(meters: number | string | null | undefined, digits = 2) {
  const m = Number(meters ?? 0);
  return (m / 1000).toFixed(digits);
}

export function duration(totalSeconds: number | null | undefined) {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds)) return "--:--";
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

export function pace(secondsPerKm: number | string | null | undefined) {
  const v = Number(secondsPerKm);
  if (!secondsPerKm || !Number.isFinite(v) || v <= 0 || v > 3600) return "--:--";
  const s = Math.round(v);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function paceFrom(distanceM: number, seconds: number) {
  if (!distanceM || distanceM < 10) return null;
  return seconds / (distanceM / 1000);
}

export function thDate(iso: string | Date | null | undefined, withTime = false) {
  if (!iso) return "-";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    year: "2-digit",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(d);
}

export function thTime(iso: string | Date) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("th-TH", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
}

// "2026-11-28T06:00" (datetime-local, Bangkok) -> ISO string
export function bangkokLocalToIso(local: string) {
  if (!local) return "";
  return new Date(`${local}:00+07:00`).toISOString();
}

// ISO -> "YYYY-MM-DDTHH:mm" in Bangkok, for datetime-local inputs
export function isoToBangkokLocal(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 7 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

export function bangkokDateKey(iso: string | Date) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

// PostgREST returns geography points as EWKB hex (little endian, with SRID).
export function parsePointHex(hex: string | null | undefined): { lat: number; lng: number } | null {
  if (!hex || typeof hex !== "string" || hex.length < 50) return null;
  try {
    const bytes = new Uint8Array(hex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
    const dv = new DataView(bytes.buffer);
    const le = bytes[0] === 1;
    const type = dv.getUint32(1, le);
    const hasSrid = (type & 0x20000000) !== 0;
    const off = 5 + (hasSrid ? 4 : 0);
    return { lng: dv.getFloat64(off, le), lat: dv.getFloat64(off + 8, le) };
  } catch {
    return null;
  }
}
