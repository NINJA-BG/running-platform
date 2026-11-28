// Read runs recorded by a watch or another app: GPX, TCX (XML) and FIT (Garmin binary).
// Runs in the browser; the server re-checks every point the same way as live GPS.
import { haversine } from "@/lib/gps";

export type FilePoint = { t: number; lat: number; lng: number; alt: number | null; hr: number | null };
export type ParsedActivity = { points: FilePoint[]; sport: string | null; name: string | null };

const num = (s: string | null | undefined) => (s === null || s === undefined || s.trim() === "" ? null : Number(s));

// Match by local name so namespaced tags (gpxtpx:hr, ns3:TPX…) are found in any browser.
function byTag(el: Element | Document, local: string) {
  const l = local.toLowerCase();
  return Array.from(el.getElementsByTagName("*")).filter((e) => (e.localName || e.nodeName.split(":").pop() || "").toLowerCase() === l);
}
const text = (el: Element, local: string) => byTag(el, local)[0]?.textContent ?? null;

export function parseGpx(xml: string): ParsedActivity {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("BAD_FILE");
  const pts: FilePoint[] = [];
  for (const p of byTag(doc, "trkpt")) {
    const t = Date.parse(text(p, "time") ?? "");
    const lat = num(p.getAttribute("lat")), lng = num(p.getAttribute("lon"));
    if (!Number.isFinite(t) || lat === null || lng === null) continue;
    pts.push({ t, lat, lng, alt: num(text(p, "ele")), hr: num(text(p, "hr")) });
  }
  const type = (text(doc.documentElement, "type") ?? "").toLowerCase();
  return { points: pts, sport: type.includes("walk") ? "walk" : type.includes("hik") ? "hike" : type.includes("trail") ? "trail_run" : type ? "run" : null, name: byTag(doc, "trk")[0] ? text(byTag(doc, "trk")[0], "name") : null };
}

export function parseTcx(xml: string): ParsedActivity {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("BAD_FILE");
  const pts: FilePoint[] = [];
  for (const tp of byTag(doc, "Trackpoint")) {
    const pos = byTag(tp, "Position")[0];
    if (!pos) continue;
    const t = Date.parse(text(tp, "Time") ?? "");
    const lat = num(text(pos, "LatitudeDegrees")), lng = num(text(pos, "LongitudeDegrees"));
    if (!Number.isFinite(t) || lat === null || lng === null) continue;
    const hrEl = byTag(tp, "HeartRateBpm")[0];
    pts.push({ t, lat, lng, alt: num(text(tp, "AltitudeMeters")), hr: hrEl ? num(text(hrEl, "Value")) : null });
  }
  const sport = (byTag(doc, "Activity")[0]?.getAttribute("Sport") ?? "").toLowerCase();
  return { points: pts, sport: sport === "running" ? "run" : sport === "other" || !sport ? null : null, name: null };
}

export async function parseFit(buf: ArrayBuffer): Promise<ParsedActivity> {
  const { Decoder, Stream } = await import("@garmin/fitsdk");
  const decoder = new Decoder(Stream.fromArrayBuffer(buf));
  if (!decoder.isFIT()) throw new Error("BAD_FILE");
  const { messages } = decoder.read({ convertDateTimesToDates: true });
  const semi = 180 / 2 ** 31;
  const pts: FilePoint[] = [];
  type Rec = { timestamp?: Date; positionLat?: number; positionLong?: number; enhancedAltitude?: number; altitude?: number; heartRate?: number };
  for (const r of ((messages.recordMesgs ?? []) as Rec[])) {
    if (r.positionLat === undefined || r.positionLong === undefined || !r.timestamp) continue;
    pts.push({ t: r.timestamp.getTime(), lat: r.positionLat * semi, lng: r.positionLong * semi, alt: r.enhancedAltitude ?? r.altitude ?? null, hr: r.heartRate ?? null });
  }
  const s = String((messages.sessionMesgs?.[0] as { sport?: string } | undefined)?.sport ?? "").toLowerCase();
  return { points: pts, sport: s === "walking" ? "walk" : s === "hiking" ? "hike" : s === "running" ? "run" : null, name: null };
}

export async function parseActivityFile(file: File): Promise<ParsedActivity> {
  const name = file.name.toLowerCase();
  let a: ParsedActivity;
  if (name.endsWith(".fit")) a = await parseFit(await file.arrayBuffer());
  else {
    const xml = await file.text();
    a = name.endsWith(".tcx") || xml.includes("TrainingCenterDatabase") ? parseTcx(xml) : parseGpx(xml);
  }
  a.points.sort((x, y) => x.t - y.t);
  return a;
}

export function summarize(points: FilePoint[]) {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += haversine(points[i - 1], points[i]);
  const secs = points.length > 1 ? (points[points.length - 1].t - points[0].t) / 1000 : 0;
  return { distanceM: d, seconds: secs, start: points[0]?.t ?? 0, hasHr: points.some((p) => p.hr), hasAlt: points.some((p) => p.alt !== null) };
}

// Keep at most `max` points, spread evenly (keeps first and last).
export function thinPoints<T>(a: T[], max = 8000): T[] {
  if (a.length <= max) return a;
  const step = (a.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => a[Math.round(i * step)]);
}
