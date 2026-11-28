"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { config } from "@/lib/config";
import { haversine } from "@/lib/gps";
import { saveRoute } from "@/app/actions/org";
import { RouteSvg } from "@/components/route-map";
import { Alert } from "@/components/ui";
import "mapbox-gl/dist/mapbox-gl.css";

type C = [number, number];
type Cp = { name: string; lat: number; lng: number; radius_m: number };

function lengthOf(coords: C[]) {
  let m = 0;
  for (let i = 1; i < coords.length; i++) m += haversine({ lat: coords[i - 1][1], lng: coords[i - 1][0] }, { lat: coords[i][1], lng: coords[i][0] });
  return m;
}

function parseGpx(text: string): C[] {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const pts = [...doc.getElementsByTagName("trkpt"), ...doc.getElementsByTagName("rtept")];
  return pts.map((p) => [Number(p.getAttribute("lon")), Number(p.getAttribute("lat"))] as C).filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]));
}

export function RouteEditor({ eventId, distanceId, targetM, initialCoords, initialCheckpoints, back, center }: { eventId: string; distanceId: string; targetM: number; initialCoords: C[]; initialCheckpoints: Cp[]; back: string; center?: { lat: number; lng: number } | null }) {
  const router = useRouter();
  const [coords, setCoords] = useState<C[]>(initialCoords);
  const [cps, setCps] = useState<Cp[]>(initialCheckpoints);
  const [mode, setMode] = useState<"route" | "checkpoint">("route");
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<import("mapbox-gl").Map | null>(null);
  const markers = useRef<import("mapbox-gl").Marker[]>([]);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const hasMap = Boolean(config.mapboxToken);

  useEffect(() => {
    if (!hasMap || !mapEl.current) return;
    let m: import("mapbox-gl").Map;
    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      mapboxgl.accessToken = config.mapboxToken;
      m = new mapboxgl.Map({ container: mapEl.current!, style: "mapbox://styles/mapbox/streets-v12", center: initialCoords[0] ?? (center ? [center.lng, center.lat] : [100.5418, 13.7308]), zoom: 14 });
      map.current = m;
      m.on("load", () => {
        m.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } } });
        m.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#2550d9", "line-width": 5 } });
        setCoords((c) => [...c]);
      });
      m.on("click", (e) => {
        const c: C = [Number(e.lngLat.lng.toFixed(6)), Number(e.lngLat.lat.toFixed(6))];
        if (modeRef.current === "route") setCoords((x) => [...x, c]);
        else setCps((x) => [...x, { name: `CP${x.length + 1}`, lng: c[0], lat: c[1], radius_m: 50 }]);
      });
    })();
    return () => m?.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMap]);

  useEffect(() => {
    const m = map.current;
    if (!m || !m.isStyleLoaded()) return;
    const src = m.getSource("route") as import("mapbox-gl").GeoJSONSource | undefined;
    src?.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } });
    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      markers.current.forEach((k) => k.remove());
      markers.current = cps.map((c) => new mapboxgl.Marker({ color: "#d97706" }).setLngLat([c.lng, c.lat]).addTo(m));
    })();
  }, [coords, cps]);

  async function save() {
    setSaving(true);
    setMsg(null);
    const r = await saveRoute(eventId, distanceId, coords, cps);
    setSaving(false);
    if (r.error) setMsg({ tone: "bad", text: r.error });
    else { setMsg({ tone: "ok", text: r.ok! }); router.push(back); }
  }

  const len = lengthOf(coords);
  const diff = len - targetM;

  return (
    <div className="flex flex-col gap-4">
      {!hasMap && <Alert dark={false} tone="info">ยังไม่ได้ตั้งค่า Mapbox token จึงคลิกวาดบนแผนที่ไม่ได้ นำเข้าเส้นทางจากไฟล์ GPX (ส่งออกได้จาก Strava, Garmin หรือ Google My Maps) และเพิ่ม Checkpoint ด้วยพิกัดแทน</Alert>}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line-light bg-white p-3">
        {hasMap && (
          <div role="group" aria-label="โหมดคลิก" className="flex gap-1 rounded-lg bg-bg-light p-1">
            {([["route", "คลิกเพื่อวาดเส้นทาง"], ["checkpoint", "คลิกเพื่อวาง Checkpoint"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={`h-9 rounded-md px-3 text-sm ${mode === k ? "bg-white font-semibold text-navy shadow-sm" : "text-slate-muted"}`}>{l}</button>)}
          </div>
        )}
        <button type="button" onClick={() => setCoords((c) => c.slice(0, -1))} disabled={!coords.length} className="h-9 rounded-lg border border-[#cbd3e1] px-3 text-sm disabled:opacity-40">ย้อนจุดล่าสุด</button>
        <button type="button" onClick={() => { if (confirm("ล้างเส้นทางทั้งหมด?")) { setCoords([]); setCps([]); } }} className="h-9 rounded-lg border border-[#cbd3e1] px-3 text-sm">ล้างทั้งหมด</button>
        <label className="relative h-9 cursor-pointer rounded-lg border border-[#cbd3e1] px-3 py-1.5 text-sm">นำเข้า GPX
          <input type="file" accept=".gpx,application/gpx+xml,application/xml" className="absolute inset-0 opacity-0" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const c = parseGpx(await f.text());
            if (c.length < 2) setMsg({ tone: "bad", text: "ไม่พบจุดเส้นทางในไฟล์นี้" });
            else { const step = Math.max(1, Math.floor(c.length / 2000)); setCoords(c.filter((_, i) => i % step === 0)); setMsg(null); }
            e.target.value = "";
          }} />
        </label>
        <span className="ml-auto text-sm">ระยะเส้นทาง <b>{(len / 1000).toFixed(2)} กม.</b> <span className={Math.abs(diff) > targetM * 0.03 ? "text-warn" : "text-ok"}>({diff >= 0 ? "+" : ""}{(diff / 1000).toFixed(2)} จากเป้า {(targetM / 1000).toFixed(2)})</span></span>
      </div>
      {hasMap ? <div ref={mapEl} className="h-[460px] overflow-hidden rounded-2xl border border-line-light" /> : <RouteSvg lines={[{ coords, color: "#2550d9" }]} points={cps.map((c) => ({ lat: c.lat, lng: c.lng, label: c.name }))} height={320} dark={false} />}

      <section className="flex flex-col gap-2 rounded-2xl border border-line-light bg-white p-4">
        <h2 className="font-semibold">Checkpoint ({cps.length})</h2>
        <p className="text-xs text-slate-muted">นักวิ่งต้องมีจุด GPS อยู่ในรัศมีของทุก Checkpoint ถึงจะนับผล Race แบบ On-site</p>
        {cps.map((c, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <input aria-label="ชื่อ Checkpoint" value={c.name} onChange={(e) => setCps((x) => x.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} className="h-9 w-32 rounded-lg border border-[#cbd3e1] px-2" />
            <input aria-label="ละติจูด" type="number" step="any" value={c.lat} onChange={(e) => setCps((x) => x.map((y, j) => (j === i ? { ...y, lat: +e.target.value } : y)))} className="h-9 w-32 rounded-lg border border-[#cbd3e1] px-2" />
            <input aria-label="ลองจิจูด" type="number" step="any" value={c.lng} onChange={(e) => setCps((x) => x.map((y, j) => (j === i ? { ...y, lng: +e.target.value } : y)))} className="h-9 w-32 rounded-lg border border-[#cbd3e1] px-2" />
            <label className="flex items-center gap-1">รัศมี<input type="number" min={10} max={500} value={c.radius_m} onChange={(e) => setCps((x) => x.map((y, j) => (j === i ? { ...y, radius_m: +e.target.value } : y)))} className="h-9 w-20 rounded-lg border border-[#cbd3e1] px-2" />ม.</label>
            <button type="button" onClick={() => setCps((x) => x.filter((_, j) => j !== i))} className="text-bad">ลบ</button>
          </div>
        ))}
        {!hasMap && <button type="button" onClick={() => setCps((x) => [...x, { name: `CP${x.length + 1}`, lat: coords[0]?.[1] ?? 13.73, lng: coords[0]?.[0] ?? 100.54, radius_m: 50 }])} className="w-fit rounded-lg border border-[#cbd3e1] px-3 py-1.5 text-sm">+ เพิ่ม Checkpoint</button>}
      </section>
      {msg && <Alert dark={false} tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex justify-end"><button type="button" onClick={save} disabled={saving || coords.length < 2} className="h-11 rounded-full bg-royal px-6 font-semibold text-white disabled:bg-[#a7b4cf]">{saving ? "กำลังบันทึก…" : "บันทึกเส้นทาง"}</button></div>
    </div>
  );
}
